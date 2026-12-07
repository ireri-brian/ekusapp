import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { MembershipStatus, Prisma } from '@prisma/client';
import type { Express } from 'express';
import { ImageStorageService } from './image-storage.service';
import { PrismaService } from './prisma.service';

const publicUserSelect = {
  id: true,
  username: true,
  profile: { select: { displayName: true, bio: true, instagramHandle: true, tiktokHandle: true, avatarUrl: true, course: true, academicYear: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class SocialService {
  private readonly logger = new Logger(SocialService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImageStorageService,
  ) {}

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
    await this.purgeExpiredStatuses();
    const now = new Date();
    const rows = await this.prisma.statusUpdate.findMany({
      where: {
        expiresAt: { gt: now },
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
        _count: { select: { views: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(({ views, _count, ...story }) => ({
      ...story,
      viewedByMe: views.length > 0,
      viewerCount: _count.views,
    }));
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
    const view = await this.prisma.statusView.upsert({
      where: { statusId_viewerId: { statusId, viewerId: userId } },
      create: { statusId, viewerId: userId },
      update: { viewedAt: new Date() },
    });
    const viewerCount = await this.prisma.statusView.count({ where: { statusId } });
    return { ...view, viewerCount };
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

  async createImageStatus(userId: string, file: Express.Multer.File, text?: string) {
    const stored = await this.images.storeImage('social', file);
    const now = new Date();
    try {
      return await this.prisma.statusUpdate.create({
        data: {
          authorId: userId,
          text: text?.trim() || null,
          imageUrl: stored.url,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        },
      });
    } catch (issue) {
      try {
        await this.images.deleteSocialImage(stored.url);
      } catch (cleanupIssue) {
        this.logger.error('Failed to clean up an image after status creation failed.', cleanupIssue);
      }
      throw issue;
    }
  }

  async deleteStatus(userId: string, statusId: string) {
    const status = await this.prisma.statusUpdate.findFirst({
      where: { id: statusId, authorId: userId },
      select: { id: true, imageUrl: true },
    });
    if (!status) throw new NotFoundException('Status not found.');
    if (status.imageUrl) await this.images.deleteSocialImage(status.imageUrl);
    await this.prisma.statusUpdate.delete({ where: { id: statusId } });
    return { success: true };
  }

  async purgeExpiredStatuses() {
    const now = new Date();
    const expired = await this.prisma.statusUpdate.findMany({
      where: { expiresAt: { lte: now } },
      select: { id: true, imageUrl: true },
      orderBy: { expiresAt: 'asc' },
      take: 100,
    });
    for (const status of expired) {
      try {
        if (status.imageUrl) await this.images.deleteSocialImage(status.imageUrl);
        await this.prisma.statusUpdate.deleteMany({
          where: { id: status.id, expiresAt: { lte: now } },
        });
      } catch (issue) {
        this.logger.error(`Failed to clean up expired status ${status.id}.`, issue);
      }
    }
  }

  async createPost(userId: string, files: Express.Multer.File[], caption?: string) {
    if (files.length < 1 || files.length > 3) {
      throw new ConflictException('A post must contain between 1 and 3 images.');
    }
    const storedImages: { url: string }[] = [];
    let postId: string;
    try {
      for (const file of files) storedImages.push(await this.images.storeImage('social', file));
      const post = await this.prisma.socialPost.create({
        data: {
          authorId: userId,
          caption: caption?.trim() || null,
          images: {
            create: storedImages.map((image, position) => ({ imageUrl: image.url, position })),
          },
        },
        select: { id: true },
      });
      postId = post.id;
    } catch (issue) {
      for (const image of storedImages) {
        try {
          await this.images.deleteSocialImage(image.url);
        } catch (cleanupIssue) {
          this.logger.error('Failed to clean up an image after post creation failed.', cleanupIssue);
        }
      }
      throw issue;
    }
    return this.post(userId, postId);
  }

  async posts(viewerId: string, authorId: string) {
    await this.assertVisiblePostAuthor(viewerId, authorId);
    const rows = await this.prisma.socialPost.findMany({
      where: { authorId, author: { is: this.visiblePostAuthorWhere(viewerId) } },
      include: this.postInclude(viewerId),
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(({ likes, _count, ...post }) => ({
      ...post,
      likedByMe: likes.length > 0,
      likeCount: _count.likes,
      commentCount: _count.comments,
      viewerCount: _count.views,
    }));
  }

  async feed(viewerId: string) {
    const rows = await this.prisma.socialPost.findMany({
      where: { author: { is: this.visiblePostAuthorWhere(viewerId) } },
      include: this.postInclude(viewerId),
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(({ likes, _count, ...post }) => ({
      ...post,
      likedByMe: likes.length > 0,
      likeCount: _count.likes,
      commentCount: _count.comments,
      viewerCount: _count.views,
    }));
  }

  async post(viewerId: string, postId: string) {
    const post = await this.prisma.socialPost.findFirst({
      where: { id: postId, author: { is: this.visiblePostAuthorWhere(viewerId) } },
      include: this.postInclude(viewerId, 20),
    });
    if (!post) throw new NotFoundException('This post is not available.');
    const { likes, _count, ...result } = post;
    return {
      ...result,
      likedByMe: likes.length > 0,
      likeCount: _count.likes,
      commentCount: _count.comments,
      viewerCount: _count.views,
    };
  }

  async deletePost(userId: string, postId: string) {
    const post = await this.prisma.socialPost.findFirst({
      where: { id: postId, authorId: userId },
      include: { images: { select: { imageUrl: true } } },
    });
    if (!post) throw new NotFoundException('Post not found.');
    for (const image of post.images) await this.images.deleteSocialImage(image.imageUrl);
    await this.prisma.socialPost.delete({ where: { id: postId } });
    return { success: true };
  }

  async markPostViewed(userId: string, postId: string) {
    const post = await this.visiblePost(userId, postId);
    if (post.authorId !== userId) {
      await this.prisma.socialPostView.upsert({
        where: { postId_viewerId: { postId, viewerId: userId } },
        create: { postId, viewerId: userId },
        update: { viewedAt: new Date() },
      });
    }
    const count = await this.prisma.socialPostView.count({ where: { postId } });
    return { viewerCount: count };
  }

  async likePost(userId: string, postId: string) {
    await this.visiblePost(userId, postId);
    await this.prisma.socialPostLike.upsert({
      where: { postId_userId: { postId, userId } },
      create: { postId, userId },
      update: {},
    });
    return this.post(userId, postId);
  }

  async unlikePost(userId: string, postId: string) {
    await this.visiblePost(userId, postId);
    await this.prisma.socialPostLike.deleteMany({ where: { postId, userId } });
    return this.post(userId, postId);
  }

  async postComments(userId: string, postId: string) {
    await this.visiblePost(userId, postId);
    const comments = await this.prisma.socialPostComment.findMany({
      where: { postId },
      include: { author: { select: publicUserSelect } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return comments.reverse();
  }

  async createPostComment(userId: string, postId: string, text: string) {
    await this.visiblePost(userId, postId);
    return this.prisma.socialPostComment.create({
      data: { postId, authorId: userId, text: text.trim() },
      include: { author: { select: publicUserSelect } },
    });
  }

  private postInclude(viewerId: string, comments = 2) {
    return {
      author: {
        select: {
          id: true,
          username: true,
          profile: { select: { displayName: true, avatarUrl: true } },
        },
      },
      images: { orderBy: { position: 'asc' as const } },
      likes: { where: { userId: viewerId }, select: { userId: true }, take: 1 },
      comments: {
        include: { author: { select: publicUserSelect } },
        orderBy: { createdAt: 'desc' as const },
        take: comments,
      },
      _count: { select: { likes: true, comments: true, views: true } },
    } satisfies Prisma.SocialPostInclude;
  }

  private async visiblePost(userId: string, postId: string) {
    const post = await this.prisma.socialPost.findFirst({
      where: { id: postId, author: { is: this.visiblePostAuthorWhere(userId) } },
      select: { id: true, authorId: true },
    });
    if (!post) throw new NotFoundException('This post is not available.');
    return post;
  }

  private async assertVisiblePostAuthor(userId: string, authorId: string) {
    const author = await this.prisma.user.findFirst({
      where: { id: authorId, ...this.visiblePostAuthorWhere(userId) },
      select: { id: true },
    });
    if (!author) throw new NotFoundException('This member profile is not available.');
  }

  private visiblePostAuthorWhere(userId: string): Prisma.UserWhereInput {
    return {
      status: MembershipStatus.VERIFIED,
      blocksMade: { none: { blockedId: userId } },
      blocksReceived: { none: { blockerId: userId } },
    };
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
