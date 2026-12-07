import { ConnectedSocket, MessageBody, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { verify } from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import { EkusaService } from './ekusa.service';
import { PrismaService } from './prisma.service';

type SocketPayload = { conversationId: string; text: string };
type ReadPayload = { messageId: string };

function socketCorsOrigins() {
  const origins = new Set((process.env.CORS_ORIGIN || '').split(',').map(origin => origin.trim()).filter(Boolean));
  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:8081');
    origins.add('http://127.0.0.1:8081');
    const codespaceName = process.env.CODESPACE_NAME;
    const forwardingDomain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || 'app.github.dev';
    if (codespaceName) origins.add(`https://${codespaceName}-8081.${forwardingDomain}`);
  }
  return [...origins];
}

@WebSocketGateway({ cors: { origin: socketCorsOrigins(), credentials: true } })
export class MessagingGateway implements OnGatewayInit, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly socketsByUser = new Map<string, Set<string>>();
  private readonly lastSeenByUser = new Map<string, string>();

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
    const userId = client.data.userId as string;
    const userSockets = this.socketsByUser.get(userId) || new Set<string>();
    userSockets.add(client.id);
    this.socketsByUser.set(userId, userSockets);
    await client.join(`user:${userId}`);
  }

  async handleDisconnect(client: Socket) {
    const userId = client.data.userId as string | undefined;
    if (!userId) return;
    for (const room of client.rooms) {
      if (room !== client.id && room !== `user:${userId}`) {
        client.to(room).emit('typing.stopped', { conversationId: room, userId });
      }
    }

    const userSockets = this.socketsByUser.get(userId);
    userSockets?.delete(client.id);
    if (userSockets?.size) return;
    this.socketsByUser.delete(userId);
    const lastSeenAt = new Date().toISOString();
    this.lastSeenByUser.set(userId, lastSeenAt);
    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId },
      select: { conversationId: true },
    });
    for (const { conversationId } of memberships) {
      this.server.to(conversationId).emit('presence.updated', {
        conversationId,
        userId,
        online: false,
        lastSeenAt,
      });
    }
  }

  @SubscribeMessage('conversation.join')
  async joinConversation(@ConnectedSocket() client: Socket, @MessageBody() payload?: { conversationId?: string }) {
    const userId = client.data.userId as string;
    const conversationId = payload?.conversationId;
    if (!conversationId) return { event: 'error', data: { message: 'Conversation ID is required.' } };
    const memberships = await this.prisma.conversationMember.findMany({
      where: { conversationId },
      select: { userId: true },
    });
    if (!memberships.some(member => member.userId === userId)) {
      return { event: 'error', data: { message: 'Conversation access denied.' } };
    }
    await client.join(conversationId);
    client.emit('presence.snapshot', {
      conversationId,
      users: memberships.map(({ userId: participantId }) => ({
        userId: participantId,
        online: Boolean(this.socketsByUser.get(participantId)?.size),
        lastSeenAt: this.lastSeenByUser.get(participantId) || null,
      })),
    });
    this.server.to(conversationId).emit('presence.updated', {
      conversationId,
      userId,
      online: true,
      lastSeenAt: this.lastSeenByUser.get(userId) || null,
    });
    return { event: 'conversation.joined', data: { conversationId } };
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

  @SubscribeMessage('message.delivered')
  async delivered(@ConnectedSocket() client: Socket, @MessageBody() payload?: ReadPayload) {
    const messageId = payload?.messageId;
    if (!messageId) return { event: 'error', data: { message: 'Message ID is required.' } };
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: { id: true, conversationId: true, senderId: true },
    });
    if (!message) return { event: 'error', data: { message: 'Message not found.' } };
    const userId = client.data.userId as string;
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: message.conversationId, userId } },
      select: { id: true },
    });
    if (!membership) return { event: 'error', data: { message: 'Conversation access denied.' } };
    const deliveredAt = new Date();
    const result = await this.prisma.messageReceipt.updateMany({
      where: { messageId, userId, deliveredAt: null, message: { senderId: { not: userId } } },
      data: { deliveredAt },
    });
    if (result.count) {
      this.server.to(message.conversationId).emit('message.delivered', { messageId, userId, deliveredAt });
    }
    return { event: 'message.delivered.acknowledged', data: { messageId, deliveredAt } };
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

  publishConversationRead(conversationId: string, userId: string, readAt: Date) {
    this.server?.to(conversationId).emit('conversation.read', { conversationId, userId, readAt });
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
