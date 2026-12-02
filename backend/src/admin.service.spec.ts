import { ForbiddenException } from '@nestjs/common';
import { AnnouncementState } from '@prisma/client';
import { AdminService } from './admin.service';
import { PrismaService } from './prisma.service';

describe('AdminService', () => {
  const prisma = {
    announcement: {
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
  };
  const service = new AdminService(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it('does not allow deleting a published announcement', async () => {
    prisma.announcement.findUnique.mockResolvedValue({ id: 'announcement-1', state: AnnouncementState.PUBLISHED });

    await expect(service.deleteAnnouncement('admin-1', 'announcement-1'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.announcement.delete).not.toHaveBeenCalled();
  });
});
