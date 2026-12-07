import { MessagingGateway } from './messaging.gateway';
import { EkusaService } from './ekusa.service';
import { PrismaService } from './prisma.service';
import { Server, Socket } from 'socket.io';

describe('MessagingGateway delivery receipts', () => {
  const prisma = {
    message: { findUnique: jest.fn() },
    conversationMember: { findUnique: jest.fn() },
    messageReceipt: { updateMany: jest.fn() },
  };
  const gateway = new MessagingGateway(
    prisma as unknown as PrismaService,
    {} as EkusaService,
  );
  const emit = jest.fn();
  const to = jest.fn(() => ({ emit }));
  gateway.server = { to } as unknown as Server;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('marks a message delivered for the authorized recipient and broadcasts the receipt', async () => {
    prisma.message.findUnique.mockResolvedValue({
      id: 'message-1',
      conversationId: 'conversation-1',
      senderId: 'sender-1',
    });
    prisma.conversationMember.findUnique.mockResolvedValue({ id: 'membership-1' });
    prisma.messageReceipt.updateMany.mockResolvedValue({ count: 1 });
    const client = { data: { userId: 'recipient-1' } } as unknown as Socket;

    await gateway.delivered(client, { messageId: 'message-1' });

    expect(prisma.messageReceipt.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        messageId: 'message-1',
        userId: 'recipient-1',
        deliveredAt: null,
      }),
    }));
    expect(to).toHaveBeenCalledWith('conversation-1');
    expect(emit).toHaveBeenCalledWith('message.delivered', expect.objectContaining({
      messageId: 'message-1',
      userId: 'recipient-1',
    }));
  });

  it('does not update or broadcast a receipt to a non-member', async () => {
    prisma.message.findUnique.mockResolvedValue({
      id: 'message-1',
      conversationId: 'conversation-1',
      senderId: 'sender-1',
    });
    prisma.conversationMember.findUnique.mockResolvedValue(null);
    const client = { data: { userId: 'outsider-1' } } as unknown as Socket;

    await expect(gateway.delivered(client, { messageId: 'message-1' })).resolves.toEqual({
      event: 'error',
      data: { message: 'Conversation access denied.' },
    });
    expect(prisma.messageReceipt.updateMany).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });
});
