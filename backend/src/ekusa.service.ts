import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventState, MembershipStatus, Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

@Injectable()
export class EkusaService {
  constructor(private readonly prisma: PrismaService) {}

  async home() {
    const [announcements, events, discussions] = await Promise.all([
      this.announcementFeed(4),
      this.eventFeed(8),
      this.forumFeed(4),
    ]);
    return { announcements, events, discussions };
  }

  announcementFeed(take = 25) {
    return this.prisma.announcement.findMany({
      where: { state: 'PUBLISHED', publishedAt: { lte: new Date() } },
      orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
      take,
    });
  }

  eventFeed(take = 50) {
    return this.prisma.event.findMany({
      where: { state: EventState.PUBLISHED },
      include: { category: true, _count: { select: { registrations: true } } },
      orderBy: { startsAt: 'asc' },
      take,
    });
  }

  forumFeed(take = 25, userId?: string, category?: string) {
    return this.prisma.forumPost.findMany({
      where: { deletedAt: null, ...(category && category !== 'All' ? { category } : {}) },
      include: {
        author: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
        forumCategory: true,
        _count: { select: { comments: true, reactions: true } },
        reactions: { where: { userId: userId || '' }, select: { id: true } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  async createForumPost(userId: string, title: string, body: string, category: string) {
    const categoryName = category.trim();
    const categoryRow = await this.prisma.forumCategory.findFirst({
      where: { name: categoryName, isActive: true },
      select: { id: true },
    });
    return this.prisma.forumPost.create({
      data: {
        authorId: userId,
        title: title.trim(),
        body: body.trim(),
        category: categoryName,
        ...(categoryRow ? { categoryId: categoryRow.id } : {}),
      },
      include: {
        author: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
        forumCategory: true,
        _count: { select: { comments: true, reactions: true } },
        reactions: { where: { userId }, select: { id: true } },
      },
    });
  }

  async forumComments(postId: string) {
    const post = await this.prisma.forumPost.findFirst({
      where: { id: postId, deletedAt: null },
      select: { id: true },
    });
    if (!post) throw new NotFoundException('Forum post not found.');
    return this.prisma.forumComment.findMany({
      where: { postId },
      include: {
        author: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }

  async createForumComment(userId: string, postId: string, body: string) {
    const post = await this.prisma.forumPost.findFirst({
      where: { id: postId, deletedAt: null },
      select: { id: true },
    });
    if (!post) throw new NotFoundException('Forum post not found.');
    return this.prisma.forumComment.create({
      data: { postId, authorId: userId, body: body.trim() },
      include: {
        author: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } },
      },
    });
  }

  async toggleForumReaction(userId: string, postId: string) {
    return this.prisma.$transaction(async (tx) => {
      const post = await tx.forumPost.findFirst({
        where: { id: postId, deletedAt: null },
        select: { id: true },
      });
      if (!post) throw new NotFoundException('Forum post not found.');
      const existing = await tx.forumReaction.findUnique({
        where: { postId_userId_type: { postId, userId, type: 'LIKE' } },
        select: { id: true },
      });
      if (existing) {
        await tx.forumReaction.delete({ where: { id: existing.id } });
        return { liked: false };
      }
      await tx.forumReaction.create({ data: { postId, userId, type: 'LIKE' } });
      return { liked: true };
    });
  }

  async conversations(userId: string) {
    const rows = await this.prisma.conversation.findMany({
      where: { members: { some: { userId } } },
      include: {
        members: {
          include: { user: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } } },
        },
        messages: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, senderId: true, text: true, createdAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const conversationIds = rows.map(({ id }) => id);
    const unreadReceipts = conversationIds.length
      ? await this.prisma.messageReceipt.findMany({
          where: {
            userId,
            readAt: null,
            message: {
              conversationId: { in: conversationIds },
              senderId: { not: userId },
              deletedAt: null,
            },
          },
          select: { message: { select: { conversationId: true } } },
        })
      : [];
    const unreadByConversation = new Map<string, number>();
    for (const receipt of unreadReceipts) {
      const conversationId = receipt.message.conversationId;
      unreadByConversation.set(conversationId, (unreadByConversation.get(conversationId) || 0) + 1);
    }

    return rows.map(({ members, messages, ...conversation }) => ({
      ...conversation,
      participants: members.map(({ user }) => user),
      lastMessage: messages[0] || null,
      unreadCount: unreadByConversation.get(conversation.id) || 0,
    }));
  }

  async markConversationRead(userId: string, conversationId: string) {
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { id: true },
    });
    if (!membership) throw new ForbiddenException('You are not a member of this conversation.');
    const result = await this.prisma.messageReceipt.updateMany({
      where: {
        userId,
        readAt: null,
        message: { conversationId, senderId: { not: userId }, deletedAt: null },
      },
      data: { readAt: new Date(), deliveredAt: new Date() },
    });
    return { markedRead: result.count };
  }

  conversationRecipients(userId: string, search = '') {
    const query = search.trim();
    return this.prisma.user.findMany({
      where: {
        id: { not: userId },
        status: MembershipStatus.VERIFIED,
        profile: { isNot: null },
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
        id: true,
        username: true,
        profile: {
          select: { displayName: true, course: true, academicYear: true, avatarUrl: true },
        },
      },
      orderBy: { username: 'asc' },
      take: 100,
    });
  }

  async openConversation(userId: string, targetId: string) {
    if (userId === targetId) throw new ConflictException('You cannot start a conversation with yourself.');
    const target = await this.prisma.user.findFirst({
      where: { id: targetId, status: MembershipStatus.VERIFIED },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('Student account is unavailable.');
    const blocked = await this.prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: targetId },
          { blockerId: targetId, blockedId: userId },
        ],
      },
      select: { id: true },
    });
    if (blocked) throw new ForbiddenException('You cannot start a conversation with this student.');

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.conversation.findFirst({
        where: {
          isGroup: false,
          AND: [
            { members: { some: { userId } } },
            { members: { some: { userId: targetId } } },
          ],
        },
        select: { id: true },
      });
      if (existing) return existing;
      return tx.conversation.create({
        data: {
          members: { create: [{ userId }, { userId: targetId }] },
        },
        select: { id: true },
      });
    });
  }

  async conversationMessages(userId: string, conversationId: string, cursor?: string) {
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { id: true },
    });
    if (!membership) throw new ForbiddenException('You are not a member of this conversation.');
    return this.prisma.message.findMany({
      where: { conversationId, deletedAt: null },
      include: { sender: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } }, receipts: true, attachments: true },
      orderBy: { createdAt: 'desc' },
      take: 30,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async connectDiscover(userId: string, take = 25) {
    return this.prisma.user.findMany({
      where: {
        id: { not: userId },
        status: MembershipStatus.VERIFIED,
        profile: { isDiscoverable: true },
        connectPreference: { isDiscoverable: true },
        connectActionsReceived: { none: { actorId: userId } },
        connectActionsSent: { none: { targetId: userId } },
        blocksMade: { none: { blockedId: userId } },
        blocksReceived: { none: { blockerId: userId } },
      },
      select: {
        id: true,
        profile: { select: { displayName: true, course: true, academicYear: true, bio: true, avatarUrl: true, interests: true } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  async registerEvent(eventId: string, userId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Event" WHERE "id" = ${eventId} FOR UPDATE`;
        const event = await tx.event.findUnique({ where: { id: eventId } });
        if (!event || event.state !== EventState.PUBLISHED) throw new NotFoundException('Event is not available for registration.');
        if (event.registrationDeadline && event.registrationDeadline < new Date()) {
          throw new ConflictException('Registration for this event has closed.');
        }
        const current = await tx.eventRegistration.count({ where: { eventId, status: 'REGISTERED' } });
        if (event.capacity !== null && current >= event.capacity) throw new ConflictException('This event has reached capacity.');
        return tx.eventRegistration.create({ data: { eventId, userId } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You are already registered for this event.');
      }
      throw error;
    }
  }

  async sendMessage(userId: string, conversationId: string, text: string) {
    const membership = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!membership) throw new ForbiddenException('You are not a member of this conversation.');
    const message = await this.prisma.message.create({
      data: { conversationId, senderId: userId, text },
      include: { sender: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } } },
    });
    const recipients = await this.prisma.conversationMember.findMany({
      where: { conversationId, userId: { not: userId } },
      select: { userId: true },
    });
    if (recipients.length) {
      await this.prisma.messageReceipt.createMany({
        data: recipients.map(({ userId: recipientId }) => ({ messageId: message.id, userId: recipientId })),
      });
    }
    return message;
  }

  async connectAction(userId: string, targetId: string, type: 'like' | 'pass') {
    if (userId === targetId) throw new ConflictException('You cannot connect with your own profile.');
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: {
          id: targetId,
          status: MembershipStatus.VERIFIED,
          profile: { isDiscoverable: true },
          connectPreference: { isDiscoverable: true },
        },
        select: { id: true },
      });
      if (!target) throw new NotFoundException('Student profile is unavailable.');
      const blocked = await tx.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: userId, blockedId: targetId },
            { blockerId: targetId, blockedId: userId },
          ],
        },
        select: { id: true },
      });
      if (blocked) throw new ForbiddenException('This profile is not available.');

      await tx.connectionAction.upsert({
        where: { actorId_targetId: { actorId: userId, targetId } },
        create: { actorId: userId, targetId, type },
        update: { type, createdAt: new Date() },
      });
      if (type !== 'like') return { matched: false };

      const mutual = await tx.connectionAction.findFirst({
        where: { actorId: targetId, targetId: userId, type: 'like' },
      });
      if (!mutual) return { matched: false };

      const [userAId, userBId] = [userId, targetId].sort();
      const match = await tx.match.upsert({
        where: { userAId_userBId: { userAId, userBId } },
        create: { userAId, userBId },
        update: {},
      });
      await tx.notification.create({
        data: { userId, title: 'It’s a match!', body: 'You and another EKUSA student are interested in connecting.' },
      });
      await tx.notification.create({
        data: { userId: targetId, title: 'It’s a match!', body: 'You and another EKUSA student are interested in connecting.' },
      });
      return { matched: true, matchId: match.id };
    });
  }
}
