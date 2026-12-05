import { ConflictException } from '@nestjs/common';
import { SocialService } from './social.service';
import { PrismaService } from './prisma.service';

describe('SocialService', () => {
  const prisma = {
    user: { findFirst: jest.fn(), findMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    userFollow: { findMany: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
    statusUpdate: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
    statusView: { upsert: jest.fn() },
  };
  const service = new SocialService(prisma as unknown as PrismaService);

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

    await expect(service.markStoryViewed('member-1', 'status-1')).resolves.toEqual({
      statusId: 'status-1',
      viewerId: 'member-1',
    });
    expect(prisma.statusView.upsert).toHaveBeenCalledWith({
      where: { statusId_viewerId: { statusId: 'status-1', viewerId: 'member-1' } },
      create: { statusId: 'status-1', viewerId: 'member-1' },
      update: { viewedAt: expect.any(Date) },
    });
  });

  it('returns viewed state with active statuses', async () => {
    prisma.statusUpdate.findMany.mockResolvedValue([
      { id: 'status-1', views: [{ viewerId: 'member-1' }] },
      { id: 'status-2', views: [] },
    ]);

    await expect(service.stories('member-1')).resolves.toEqual([
      { id: 'status-1', viewedByMe: true },
      { id: 'status-2', viewedByMe: false },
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

    expect(prisma.statusUpdate.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lte: expect.any(Date) } },
    });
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
});
