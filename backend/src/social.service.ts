import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MembershipStatus, Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

const publicUserSelect = {
  id: true,
  username: true,
  profile: { select: { displayName: true, bio: true, instagramHandle: true, tiktokHandle: true, avatarUrl: true, course: true, academicYear: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class SocialService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { _count: { select: { followers: true, following: true } } },
    });
    return {
      followerCount: user._count.followers,
      followingCount: user._count.following,
    };
  }

  async discover(userId: string, search = '') {
    const query = search.trim();
    const users = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        status: MembershipStatus.VERIFIED,
        profile: { is: { isDiscoverable: true } },
        blocksMade: { none: { blockedId: userId } },
        blocksReceived: { none: { blockerId: userId } },
        ...(query
          ? {
              OR: [
                { username: { contains: query, mode: 'insensitive' as const } },
                { profile: { is: { displayName: { contains: query, mode: 'insensitive' as const } } } },
                { profile: { is: { course: { contains: query, mode: 'insensitive' as const } } } },
              ],
            }
          : {}),
      },
      select: {
        ...publicUserSelect,
        _count: { select: { followers: true, following: true } },
      },
      orderBy: { username: 'asc' },
      take: 50,
    });
    const withCounts = users.map(({ _count, ...user }) => ({
      ...user,
      followerCount: _count.followers,
      followingCount: _count.following,
    }));
    return this.withFollowingState(userId, withCounts);
  }

  async publicProfile(userId: string, targetId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: targetId,
        status: MembershipStatus.VERIFIED,
        OR: [
          { id: userId },
          { profile: { is: { isDiscoverable: true } } },
          { followers: { some: { followerId: userId } } },
          { following: { some: { followingId: userId } } },
          { conversations: { some: { conversation: { members: { some: { userId } } } } } },
        ],
        blocksMade: { none: { blockedId: userId } },
        blocksReceived: { none: { blockerId: userId } },
      },
      select: {
        ...publicUserSelect,
        _count: { select: { followers: true, following: true } },
      },
    });
    if (!user) throw new NotFoundException('This member profile is not available.');
    const { _count, ...publicUser } = user;
    const [result] = await this.withFollowingState(userId, [{
      ...publicUser,
      followerCount: _count.followers,
      followingCount: _count.following,
    }]);
    return result;
  }

  async followers(userId: string) {
    const rows = await this.prisma.userFollow.findMany({
      where: {
        followingId: userId,
        follower: { is: { status: MembershipStatus.VERIFIED } },
      },
      select: { follower: { select: publicUserSelect } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return this.withFollowingState(userId, rows.map(row => row.follower));
  }

  async following(userId: string) {
    const rows = await this.prisma.userFollow.findMany({
      where: {
        followerId: userId,
        following: { is: { status: MembershipStatus.VERIFIED } },
      },
      select: { following: { select: publicUserSelect } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return this.withFollowingState(userId, rows.map(row => row.following));
  }

  async follow(userId: string, targetId: string) {
    if (userId === targetId) throw new ConflictException('You cannot follow yourself.');
    const target = await this.findFollowableUser(userId, targetId);
    if (!target) throw new NotFoundException('This member is not available to follow.');
    await this.prisma.userFollow.upsert({
      where: { followerId_followingId: { followerId: userId, followingId: targetId } },
      create: { followerId: userId, followingId: targetId },
      update: {},
    });
    return this.summary(userId);
  }

  async unfollow(userId: string, targetId: string) {
    await this.prisma.userFollow.deleteMany({
      where: { followerId: userId, followingId: targetId },
    });
    return this.summary(userId);
  }

  async stories(userId: string) {
    await this.prisma.statusUpdate.deleteMany({ where: { expiresAt: { lte: new Date() } } });
    const rows = await this.prisma.statusUpdate.findMany({
      where: {
        expiresAt: { gt: new Date() },
        author: { is: this.visibleStatusAuthorWhere(userId) },
      },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            profile: { select: { displayName: true, avatarUrl: true } },
          },
        },
        views: { where: { viewerId: userId }, select: { viewerId: true }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(({ views, ...story }) => ({ ...story, viewedByMe: views.length > 0 }));
  }

  async markStoryViewed(userId: string, statusId: string) {
    const status = await this.prisma.statusUpdate.findFirst({
      where: {
        id: statusId,
        expiresAt: { gt: new Date() },
        author: { is: this.visibleStatusAuthorWhere(userId) },
      },
      select: { id: true },
    });
    if (!status) throw new NotFoundException('This status is no longer available.');
    return this.prisma.statusView.upsert({
      where: { statusId_viewerId: { statusId, viewerId: userId } },
      create: { statusId, viewerId: userId },
      update: { viewedAt: new Date() },
    });
  }

  createStatus(userId: string, text: string) {
    const now = new Date();
    return this.prisma.statusUpdate.create({
      data: {
        authorId: userId,
        text: text.trim(),
        createdAt: now,
        expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      },
    });
  }

  private async findFollowableUser(userId: string, targetId: string) {
    return this.prisma.user.findFirst({
      where: {
        id: targetId,
        status: MembershipStatus.VERIFIED,
        profile: { is: { isDiscoverable: true } },
        blocksMade: { none: { blockedId: userId } },
        blocksReceived: { none: { blockerId: userId } },
      },
      select: { id: true },
    });
  }

  private async withFollowingState<T extends { id: string }>(userId: string, users: T[]) {
    if (!users.length) {
      return users.map(user => ({ ...user, isFollowing: false, isFollowedBy: false, isFriend: false }));
    }
    const relationships = await this.prisma.userFollow.findMany({
      where: {
        OR: [
          { followerId: userId, followingId: { in: users.map(user => user.id) } },
          { followerId: { in: users.map(user => user.id) }, followingId: userId },
        ],
      },
      select: { followerId: true, followingId: true },
    });
    const followingIds = new Set(
      relationships.filter(row => row.followerId === userId).map(row => row.followingId),
    );
    const followerIds = new Set(
      relationships.filter(row => row.followingId === userId).map(row => row.followerId),
    );
    return users.map(user => {
      const isFollowing = followingIds.has(user.id);
      const isFollowedBy = followerIds.has(user.id);
      return { ...user, isFollowing, isFollowedBy, isFriend: isFollowing && isFollowedBy };
    });
  }

  private visibleStatusAuthorWhere(userId: string): Prisma.UserWhereInput {
    return {
      status: MembershipStatus.VERIFIED,
      OR: [
        { id: userId },
        { followers: { some: { followerId: userId } } },
      ],
      blocksMade: { none: { blockedId: userId } },
      blocksReceived: { none: { blockerId: userId } },
    };
  }
}
