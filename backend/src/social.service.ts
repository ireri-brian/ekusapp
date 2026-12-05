import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MembershipStatus, Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

const publicUserSelect = {
  id: true,
  username: true,
  profile: { select: { displayName: true, avatarUrl: true, course: true, academicYear: true } },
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
    const followedIds = users.length
      ? new Set((await this.prisma.userFollow.findMany({
          where: { followerId: userId, followingId: { in: users.map(user => user.id) } },
          select: { followingId: true },
        })).map(follow => follow.followingId))
      : new Set<string>();

    return users.map(({ _count, ...user }) => ({
      ...user,
      followerCount: _count.followers,
      followingCount: _count.following,
      isFollowing: followedIds.has(user.id),
    }));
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
    return this.prisma.statusUpdate.findMany({
      where: {
        expiresAt: { gt: new Date() },
        author: {
          is: {
            status: MembershipStatus.VERIFIED,
            OR: [
              { id: userId },
              { followers: { some: { followerId: userId } } },
            ],
            blocksMade: { none: { blockedId: userId } },
            blocksReceived: { none: { blockerId: userId } },
          },
        },
      },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            profile: { select: { displayName: true, avatarUrl: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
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
    if (!users.length) return users.map(user => ({ ...user, isFollowing: false }));
    const followedIds = new Set((await this.prisma.userFollow.findMany({
      where: { followerId: userId, followingId: { in: users.map(user => user.id) } },
      select: { followingId: true },
    })).map(follow => follow.followingId));
    return users.map(user => ({ ...user, isFollowing: followedIds.has(user.id) }));
  }
}
