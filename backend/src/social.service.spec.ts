import { ConflictException } from '@nestjs/common';
import { SocialService } from './social.service';
import { PrismaService } from './prisma.service';

describe('SocialService', () => {
  const prisma = {
    user: { findFirst: jest.fn(), findUniqueOrThrow: jest.fn() },
    userFollow: { findMany: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
    statusUpdate: { findMany: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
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
    }));
  });
});
