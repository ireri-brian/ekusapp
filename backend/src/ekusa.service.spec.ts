import { BadRequestException, ForbiddenException, GoneException } from '@nestjs/common';
import type { Express } from 'express';
import { EkusaService } from './ekusa.service';
import { ImageStorageService } from './image-storage.service';
import { PrismaService } from './prisma.service';

describe('EkusaService messaging unread state', () => {
  const prisma = {
    conversation: { findMany: jest.fn() },
    message: { create: jest.fn() },
    messageAttachment: { findFirst: jest.fn() },
    messageReceipt: { findMany: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() },
    conversationMember: { findUnique: jest.fn(), findMany: jest.fn() },
  };
  const images = {
    storeMessageImage: jest.fn(),
    readMessageImage: jest.fn(),
    deleteMessageImage: jest.fn(),
  };
  const service = new EkusaService(
    prisma as unknown as PrismaService,
    images as unknown as ImageStorageService,
  );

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

  it('stores an image message with view-once metadata and recipient receipts', async () => {
    prisma.conversationMember.findUnique.mockResolvedValue({ id: 'membership-1' });
    prisma.conversationMember.findMany.mockResolvedValue([{ userId: 'recipient-1' }]);
    images.storeMessageImage.mockResolvedValue({
      objectKey: 'messages/00000000-0000-0000-0000-000000000001.png',
      mimeType: 'image/png',
      sizeBytes: 8,
    });
    prisma.message.create.mockResolvedValue({
      id: 'message-1',
      conversationId: 'conversation-1',
      senderId: 'sender-1',
      text: null,
      attachments: [{ id: 'attachment-1', mimeType: 'image/png', sizeBytes: 8, viewOnce: true }],
      receipts: [{ userId: 'recipient-1', readAt: null, viewedAt: null }],
    });

    const file = { buffer: Buffer.from('image') } as Express.Multer.File;
    await expect(service.sendMessage('sender-1', 'conversation-1', '', file, true)).resolves.toMatchObject({
      id: 'message-1',
      attachments: [{ id: 'attachment-1', viewOnce: true, viewedByMe: false }],
    });
    expect(prisma.message.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        text: null,
        attachments: { create: expect.objectContaining({ viewOnce: true, objectKey: expect.stringMatching(/^messages\//) }) },
        receipts: { create: [{ userId: 'recipient-1' }] },
      }),
    }));
  });

  it('consumes view-once images for a recipient and prevents reopening', async () => {
    prisma.messageAttachment.findFirst.mockResolvedValue({
      id: 'attachment-1',
      messageId: 'message-1',
      objectKey: 'messages/00000000-0000-0000-0000-000000000001.png',
      viewOnce: true,
      message: { senderId: 'sender-1' },
    });
    prisma.conversationMember.findUnique.mockResolvedValue({ id: 'membership-1' });
    prisma.messageReceipt.findUnique.mockResolvedValue({ viewedAt: null });
    prisma.messageReceipt.updateMany.mockResolvedValue({ count: 1 });
    images.readMessageImage.mockResolvedValue({ body: Buffer.from('image'), contentType: 'image/png' });

    await expect(service.readMessageAttachment('recipient-1', 'conversation-1', 'attachment-1')).resolves.toMatchObject({
      contentType: 'image/png',
      viewOnceConsumed: true,
    });
    expect(prisma.messageReceipt.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { messageId: 'message-1', userId: 'recipient-1', viewedAt: null },
    }));

    prisma.messageReceipt.findUnique.mockResolvedValue({ viewedAt: new Date() });
    await expect(service.readMessageAttachment('recipient-1', 'conversation-1', 'attachment-1'))
      .rejects.toBeInstanceOf(GoneException);
    expect(images.readMessageImage).toHaveBeenCalledTimes(1);
  });

  it('does not allow the sender to open a view-once image', async () => {
    prisma.messageAttachment.findFirst.mockResolvedValue({
      id: 'attachment-1',
      messageId: 'message-1',
      objectKey: 'messages/00000000-0000-0000-0000-000000000001.png',
      viewOnce: true,
      message: { senderId: 'sender-1' },
    });
    prisma.conversationMember.findUnique.mockResolvedValue({ id: 'membership-1' });

    await expect(service.readMessageAttachment('sender-1', 'conversation-1', 'attachment-1'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(images.readMessageImage).not.toHaveBeenCalled();
  });

  it('rejects empty message sends and view-once without an image', async () => {
    prisma.conversationMember.findUnique.mockResolvedValue({ id: 'membership-1' });

    await expect(service.sendMessage('member-1', 'conversation-1', '')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.sendMessage('member-1', 'conversation-1', '', undefined, true)).rejects.toBeInstanceOf(BadRequestException);
    expect(images.storeMessageImage).not.toHaveBeenCalled();
  });
});
