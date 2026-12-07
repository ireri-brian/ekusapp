import { ConflictException } from '@nestjs/common';
import type { Express } from 'express';
import { SocialService } from './social.service';
import { PrismaService } from './prisma.service';

describe('SocialService', () => {
  const prisma = {
    user: { findFirst: jest.fn(), findMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    userFollow: { findMany: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
    statusUpdate: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
    statusView: { upsert: jest.fn(), count: jest.fn() },
    socialPost: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn(), delete: jest.fn() },
    socialPostView: { upsert: jest.fn(), count: jest.fn() },
    socialPostLike: { upsert: jest.fn(), deleteMany: jest.fn() },
    socialPostComment: { findMany: jest.fn(), create: jest.fn() },
  };
  const images = {
    storeImage: jest.fn(),
    deleteSocialImage: jest.fn(),
  };
  const service = new SocialService(prisma as unknown as PrismaService, images as never);

  beforeEach(() => jest.clearAllMocks());

  it('rejects following yourself', async () => {
    await expect(service.follow('member-1', 'member-1')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
    expect(prisma.userFollow.upsert).not.toHaveBeenCalled();
  });

  it('creates a follow relationship for an available member and returns updated counts', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'member-2' });
    prisma.userFollow.upsert.mockResolvedValue({});
    prisma.user.findUniqueOrThrow.mockResolvedValue({ _count: { followers: 4, following: 2 } });

    await expect(service.follow('member-1', 'member-2')).resolves.toEqual({
      followerCount: 4,
      followingCount: 2,
    });
    expect(prisma.userFollow.upsert).toHaveBeenCalledWith({
      where: { followerId_followingId: { followerId: 'member-1', followingId: 'member-2' } },
      create: { followerId: 'member-1', followingId: 'member-2' },
      update: {},
    });
  });

  it('marks a status as viewed for an eligible follower', async () => {
    prisma.statusUpdate.findFirst.mockResolvedValue({ id: 'status-1' });
    prisma.statusView.upsert.mockResolvedValue({ statusId: 'status-1', viewerId: 'member-1' });
    prisma.statusView.count.mockResolvedValue(1);

    await expect(service.markStoryViewed('member-1', 'status-1')).resolves.toEqual({
      statusId: 'status-1',
      viewerId: 'member-1',
      viewerCount: 1,
    });
    expect(prisma.statusView.upsert).toHaveBeenCalledWith({
      where: { statusId_viewerId: { statusId: 'status-1', viewerId: 'member-1' } },
      create: { statusId: 'status-1', viewerId: 'member-1' },
      update: { viewedAt: expect.any(Date) },
    });
  });

  it('returns viewed state with active statuses', async () => {
    prisma.statusUpdate.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
      { id: 'status-1', views: [{ viewerId: 'member-1' }], _count: { views: 3 } },
      { id: 'status-2', views: [], _count: { views: 0 } },
      ]);

    await expect(service.stories('member-1')).resolves.toEqual([
      { id: 'status-1', viewedByMe: true, viewerCount: 3 },
      { id: 'status-2', viewedByMe: false, viewerCount: 0 },
    ]);
  });

  it('recognizes mutual follows as friends', async () => {
    prisma.user.findMany.mockResolvedValue([{
      id: 'member-2',
      username: 'student-two',
      profile: { displayName: 'Student Two', bio: null, avatarUrl: null, course: null, academicYear: null },
      _count: { followers: 1, following: 1 },
    }]);
    prisma.userFollow.findMany.mockResolvedValue([
      { followerId: 'member-1', followingId: 'member-2' },
      { followerId: 'member-2', followingId: 'member-1' },
    ]);

    await expect(service.discover('member-1')).resolves.toEqual([expect.objectContaining({
      id: 'member-2',
      followerCount: 1,
      followingCount: 1,
      isFollowing: true,
      isFollowedBy: true,
      isFriend: true,
    })]);
  });

  it('allows opening profiles from existing conversations and includes relationship counts', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'member-2',
      username: 'student-two',
      profile: { displayName: 'Student Two', bio: null, avatarUrl: null, course: null, academicYear: null },
      _count: { followers: 3, following: 5 },
    });
    prisma.userFollow.findMany.mockResolvedValue([]);

    await expect(service.publicProfile('member-1', 'member-2')).resolves.toEqual({
      id: 'member-2',
      username: 'student-two',
      profile: { displayName: 'Student Two', bio: null, avatarUrl: null, course: null, academicYear: null },
      followerCount: 3,
      followingCount: 5,
      isFollowing: false,
      isFollowedBy: false,
      isFriend: false,
    });
    expect(prisma.user.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        OR: expect.arrayContaining([
          { conversations: { some: { conversation: { members: { some: { userId: 'member-1' } } } } } },
        ]),
      }),
    }));
  });

  it('stores trimmed text with a 24-hour expiry', async () => {
    prisma.statusUpdate.create.mockImplementation(({ data }) => Promise.resolve(data));

    await service.createStatus('member-1', '  At the campus event  ');

    const [{ data }] = prisma.statusUpdate.create.mock.calls[0];
    expect(data).toEqual(expect.objectContaining({
      authorId: 'member-1',
      text: 'At the campus event',
    }));
    expect(data.expiresAt.getTime() - data.createdAt.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('only returns unexpired statuses from the current member and followed members', async () => {
    prisma.statusUpdate.findMany.mockResolvedValue([]);

    await service.stories('member-1');

    expect(prisma.statusUpdate.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.statusUpdate.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        expiresAt: { gt: expect.any(Date) },
        author: expect.objectContaining({
          is: expect.objectContaining({
            OR: [
              { id: 'member-1' },
              { followers: { some: { followerId: 'member-1' } } },
            ],
          }),
        }),
      }),
      include: expect.objectContaining({
        views: { where: { viewerId: 'member-1' }, select: { viewerId: true }, take: 1 },
      }),
    }));
  });

  it('stores image statuses in social storage and gives them a 24-hour expiry', async () => {
    const file = { buffer: Buffer.from('image') } as Express.Multer.File;
    images.storeImage.mockResolvedValue({ url: '/api/v1/media/social/status.png' });
    prisma.statusUpdate.create.mockImplementation(({ data }) => Promise.resolve(data));

    await service.createImageStatus('member-1', file, '  Hello  ');

    expect(images.storeImage).toHaveBeenCalledWith('social', file);
    const [{ data }] = prisma.statusUpdate.create.mock.calls[0];
    expect(data).toEqual(expect.objectContaining({
      authorId: 'member-1',
      text: 'Hello',
      imageUrl: '/api/v1/media/social/status.png',
    }));
    expect(data.expiresAt.getTime() - data.createdAt.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('deletes expired status images from storage before deleting their rows', async () => {
    prisma.statusUpdate.findMany.mockResolvedValue([{
      id: 'status-1',
      imageUrl: '/api/v1/media/social/00000000-0000-0000-0000-000000000000.png',
    }]);
    prisma.statusUpdate.deleteMany.mockResolvedValue({ count: 1 });
    images.deleteSocialImage.mockResolvedValue(undefined);

    await service.purgeExpiredStatuses();

    expect(images.deleteSocialImage).toHaveBeenCalledWith(
      '/api/v1/media/social/00000000-0000-0000-0000-000000000000.png',
    );
    expect(prisma.statusUpdate.deleteMany).toHaveBeenCalledWith({
      where: { id: 'status-1', expiresAt: { lte: expect.any(Date) } },
    });
  });

  it('returns the newest posts from verified members without blocked authors', async () => {
    prisma.socialPost.findMany.mockResolvedValue([{
      id: 'post-1',
      caption: 'Campus',
      images: [{ imageUrl: '/api/v1/media/social/one.png', position: 0 }],
      comments: [],
      author: { id: 'member-2', username: 'student-two', profile: null },
      likes: [{ userId: 'member-1' }],
      _count: { likes: 3, comments: 2, views: 4 },
    }]);

    await expect(service.feed('member-1')).resolves.toEqual([expect.objectContaining({
      id: 'post-1',
      likedByMe: true,
      likeCount: 3,
      commentCount: 2,
      viewerCount: 4,
    })]);
    expect(prisma.socialPost.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        author: {
          is: expect.objectContaining({
            status: 'VERIFIED',
            blocksMade: { none: { blockedId: 'member-1' } },
            blocksReceived: { none: { blockerId: 'member-1' } },
          }),
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }));
  });

  it('creates a photo post with ordered images in social storage', async () => {
    const file = { buffer: Buffer.from('image') } as Express.Multer.File;
    images.storeImage.mockResolvedValueOnce({ url: '/api/v1/media/social/one.png' });
    prisma.socialPost.create.mockResolvedValue({ id: 'post-1' });
    prisma.socialPost.findFirst.mockResolvedValue({
      id: 'post-1',
      caption: 'Campus',
      images: [{ imageUrl: '/api/v1/media/social/one.png', position: 0 }],
      comments: [],
      author: { id: 'member-1', username: 'student', profile: null },
      likes: [],
      _count: { likes: 0, comments: 0, views: 0 },
    });

    await expect(service.createPost('member-1', [file], ' Campus ')).resolves.toEqual(expect.objectContaining({
      id: 'post-1',
      caption: 'Campus',
      likedByMe: false,
      likeCount: 0,
      commentCount: 0,
      viewerCount: 0,
    }));
    expect(images.storeImage).toHaveBeenCalledWith('social', file);
    expect(prisma.socialPost.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        authorId: 'member-1',
        caption: 'Campus',
        images: {
          create: [{ imageUrl: '/api/v1/media/social/one.png', position: 0 }],
        },
      }),
    }));
  });

  it('counts unique post viewers and does not count the author viewing their own post', async () => {
    prisma.socialPost.findFirst.mockResolvedValueOnce({ id: 'post-1', authorId: 'member-2' });
    prisma.socialPostView.upsert.mockResolvedValue({});
    prisma.socialPostView.count.mockResolvedValue(4);

    await expect(service.markPostViewed('member-1', 'post-1')).resolves.toEqual({ viewerCount: 4 });
    expect(prisma.socialPostView.upsert).toHaveBeenCalledWith({
      where: { postId_viewerId: { postId: 'post-1', viewerId: 'member-1' } },
      create: { postId: 'post-1', viewerId: 'member-1' },
      update: { viewedAt: expect.any(Date) },
    });

    prisma.socialPost.findFirst.mockResolvedValueOnce({ id: 'post-1', authorId: 'member-1' });
    await service.markPostViewed('member-1', 'post-1');
    expect(prisma.socialPostView.upsert).toHaveBeenCalledTimes(1);
  });

  it('limits photo posts to three images before uploading any of them', async () => {
    const file = { buffer: Buffer.from('image') } as Express.Multer.File;

    await expect(service.createPost('member-1', [file, file, file, file])).rejects.toThrow(
      'A post must contain between 1 and 3 images.',
    );
    expect(images.storeImage).not.toHaveBeenCalled();
  });
});
