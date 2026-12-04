import { ForbiddenException } from '@nestjs/common';
import { EkusaService } from './ekusa.service';
import { PrismaService } from './prisma.service';

describe('EkusaService messaging unread state', () => {
  const prisma = {
    conversation: { findMany: jest.fn() },
    messageReceipt: { findMany: jest.fn(), updateMany: jest.fn() },
    conversationMember: { findUnique: jest.fn() },
  };
  const service = new EkusaService(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it('adds unread receipt counts to each conversation', async () => {
    prisma.conversation.findMany.mockResolvedValue([
      { id: 'conversation-1', members: [{ user: { id: 'member-1' } }], messages: [] },
      { id: 'conversation-2', members: [{ user: { id: 'member-1' } }], messages: [] },
    ]);
    prisma.messageReceipt.findMany.mockResolvedValue([
      { message: { conversationId: 'conversation-1' } },
      { message: { conversationId: 'conversation-1' } },
    ]);

    await expect(service.conversations('member-1')).resolves.toEqual([
      { id: 'conversation-1', participants: [{ id: 'member-1' }], lastMessage: null, unreadCount: 2 },
      { id: 'conversation-2', participants: [{ id: 'member-1' }], lastMessage: null, unreadCount: 0 },
    ]);
    expect(prisma.messageReceipt.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        userId: 'member-1',
        readAt: null,
        message: expect.objectContaining({ senderId: { not: 'member-1' } }),
      }),
    }));
  });

  it('marks incoming unread messages read only for conversation members', async () => {
    prisma.conversationMember.findUnique.mockResolvedValue({ id: 'membership-1' });
    prisma.messageReceipt.updateMany.mockResolvedValue({ count: 3 });

    await expect(service.markConversationRead('member-1', 'conversation-1'))
      .resolves.toEqual({ markedRead: 3 });
    expect(prisma.messageReceipt.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        userId: 'member-1',
        readAt: null,
        message: expect.objectContaining({
          conversationId: 'conversation-1',
          senderId: { not: 'member-1' },
        }),
      }),
    }));
  });

  it('does not mark messages read for a non-member', async () => {
    prisma.conversationMember.findUnique.mockResolvedValue(null);

    await expect(service.markConversationRead('member-1', 'conversation-1'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.messageReceipt.updateMany).not.toHaveBeenCalled();
  });
});
