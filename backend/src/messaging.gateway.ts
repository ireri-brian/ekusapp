import { ConnectedSocket, MessageBody, OnGatewayInit, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { verify } from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import { EkusaService } from './ekusa.service';
import { PrismaService } from './prisma.service';

type SocketPayload = { conversationId: string; text: string };
type ReadPayload = { messageId: string };

@WebSocketGateway({ cors: { origin: process.env.CORS_ORIGIN?.split(',') || [], credentials: true } })
export class MessagingGateway implements OnGatewayInit {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ekusa: EkusaService,
  ) {}

  afterInit(server: Server) {
    server.use((client, next) => {
      void this.authenticate(client).then(() => next()).catch(() => next(new Error('Unauthorized')));
    });
  }

  async handleConnection(client: Socket) {
    if (!client.data.userId) {
      client.disconnect(true);
      return;
    }
    await client.join(`user:${client.data.userId}`);
  }

  @SubscribeMessage('conversation.join')
  async joinConversation(@ConnectedSocket() client: Socket, @MessageBody() payload: { conversationId: string }) {
    const userId = client.data.userId as string;
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: payload.conversationId, userId } },
      select: { id: true },
    });
    if (!membership) return { event: 'error', data: { message: 'Conversation access denied.' } };
    await client.join(payload.conversationId);
    return { event: 'conversation.joined', data: { conversationId: payload.conversationId } };
  }

  @SubscribeMessage('message.send')
  async send(@ConnectedSocket() client: Socket, @MessageBody() payload: SocketPayload) {
    if (!this.isMessagePayload(payload)) return { event: 'error', data: { message: 'Message payload is invalid.' } };
    const message = await this.ekusa.sendMessage(client.data.userId as string, payload.conversationId, payload.text);
    this.server.to(payload.conversationId).emit('message.received', message);
    return { event: 'message.acknowledged', data: message };
  }

  @SubscribeMessage('message.read')
  async read(@ConnectedSocket() client: Socket, @MessageBody() payload: ReadPayload) {
    const message = await this.prisma.message.findUnique({
      where: { id: payload.messageId },
      select: { id: true, conversationId: true, senderId: true },
    });
    if (!message) return { event: 'error', data: { message: 'Message not found.' } };
    const member = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: message.conversationId, userId: client.data.userId as string } },
      select: { id: true },
    });
    if (!member) return { event: 'error', data: { message: 'Conversation access denied.' } };
    const readAt = new Date();
    await this.prisma.messageReceipt.updateMany({
      where: { messageId: message.id, userId: client.data.userId as string },
      data: { readAt, deliveredAt: readAt },
    });
    this.server.to(message.conversationId).emit('message.read', { messageId: message.id, userId: client.data.userId, readAt });
    return { event: 'message.read.acknowledged', data: { messageId: message.id, readAt } };
  }

  @SubscribeMessage('typing.start')
  async typingStart(@ConnectedSocket() client: Socket, @MessageBody() payload: { conversationId: string }) {
    if (await this.isConversationMember(client, payload?.conversationId)) {
      client.to(payload.conversationId).emit('typing.started', { conversationId: payload.conversationId, userId: client.data.userId });
    }
  }

  @SubscribeMessage('typing.stop')
  async typingStop(@ConnectedSocket() client: Socket, @MessageBody() payload: { conversationId: string }) {
    if (await this.isConversationMember(client, payload?.conversationId)) {
      client.to(payload.conversationId).emit('typing.stopped', { conversationId: payload.conversationId, userId: client.data.userId });
    }
  }

  publishMessage(message: unknown, conversationId: string) {
    this.server?.to(conversationId).emit('message.received', message);
  }

  private async authenticate(client: Socket) {
    const secret = process.env.JWT_ACCESS_SECRET;
    const bearer = client.handshake.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    const token = client.handshake.auth?.token || bearer;
    if (!secret || typeof token !== 'string') throw new Error('Socket authentication is required.');

    const claims = verify(token, secret, {
      issuer: 'ekusa-api',
      audience: 'ekusa-clients',
    }) as { sub?: string; sid?: string };
    if (!claims.sub || !claims.sid) throw new Error('Socket credentials are invalid.');
    const session = await this.prisma.userSession.findFirst({
      where: {
        id: claims.sid,
        userId: claims.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { status: 'VERIFIED' },
      },
      select: { userId: true, id: true },
    });
    if (!session) throw new Error('Socket session is not authorized.');
    client.data.userId = session.userId;
  }

  private isMessagePayload(payload: SocketPayload) {
    return typeof payload?.conversationId === 'string'
      && typeof payload?.text === 'string'
      && payload.text.length > 0
      && payload.text.length <= 4000;
  }

  private async isConversationMember(client: Socket, conversationId?: string) {
    if (!conversationId) return false;
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId: client.data.userId as string } },
      select: { id: true },
    });
    return Boolean(membership);
  }
}
