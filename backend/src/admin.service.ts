import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AnnouncementState, ContentPriority, EventState, MembershipStatus, Prisma, RoleName } from '@prisma/client';
import { PrismaService } from './prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard() {
    const [members, pending, announcements, upcomingEvents, openReports] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { status: MembershipStatus.PENDING } }),
      this.prisma.announcement.count({ where: { state: AnnouncementState.PUBLISHED } }),
      this.prisma.event.count({ where: { state: EventState.PUBLISHED, startsAt: { gte: new Date() } } }),
      this.prisma.userReport.count({ where: { status: 'OPEN' } }),
    ]);
    return { members, pendingMemberships: pending, publishedAnnouncements: announcements, upcomingEvents, openReports };
  }

  listAnnouncements(page: number) {
    const take = 25;
    return this.prisma.announcement.findMany({
      orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
      skip: (page - 1) * take,
      take,
    });
  }

  async createAnnouncement(actorId: string, input: {
    title: string; body: string; imageUrl?: string | null; pinned?: boolean; priority?: 'NORMAL' | 'IMPORTANT' | 'URGENT'; targetAudience?: string;
  }) {
    const created = await this.prisma.announcement.create({ data: input });
    await this.audit(actorId, 'announcement.create', 'Announcement', created.id, { state: created.state });
    return created;
  }

  async updateAnnouncement(actorId: string, id: string, input: {
    title?: string; body?: string; imageUrl?: string | null; pinned?: boolean; priority?: ContentPriority; targetAudience?: string;
  }) {
    const current = await this.prisma.announcement.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Announcement not found.');
    if (current.state === AnnouncementState.ARCHIVED) throw new ForbiddenException('Archived announcements cannot be edited.');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.announcement.update({ where: { id }, data: input });
      await tx.administrativeAuditLog.create({
        data: { actorId, action: 'announcement.update', entityType: 'Announcement', entityId: id, details: input },
      });
      if (current.state === AnnouncementState.PUBLISHED) {
        await tx.outboxEvent.create({
          data: {
            eventType: 'announcement.updated',
            aggregateId: id,
            payload: { announcementId: id, audience: updated.targetAudience },
          },
        });
      }
      return updated;
    });
  }

  async publishAnnouncement(actorId: string, id: string, scheduledAt?: string) {
    const current = await this.prisma.announcement.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Announcement not found.');
    const schedule = scheduledAt ? new Date(scheduledAt) : null;
    if (schedule && schedule <= new Date()) throw new ForbiddenException('Scheduled publication must be in the future.');
    if (current.state === AnnouncementState.ARCHIVED) {
      throw new ForbiddenException('Archived announcements cannot be republished.');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.announcement.update({
        where: { id },
        data: schedule
          ? { state: AnnouncementState.SCHEDULED, scheduledAt: schedule, publishedAt: null }
          : { state: AnnouncementState.PUBLISHED, scheduledAt: null, publishedAt: new Date() },
      });
      await tx.administrativeAuditLog.create({
        data: {
          actorId,
          action: schedule ? 'announcement.schedule' : 'announcement.publish',
          entityType: 'Announcement',
          entityId: id,
          details: { scheduledAt },
        },
      });
      if (!schedule) {
        await tx.outboxEvent.create({
          data: {
            eventType: 'announcement.published',
            aggregateId: id,
            payload: { announcementId: id, audience: updated.targetAudience },
          },
        });
      }
      return updated;
    });
  }

  async archiveAnnouncement(actorId: string, id: string) {
    const updated = await this.prisma.announcement.update({
      where: { id },
      data: { state: AnnouncementState.ARCHIVED, archivedAt: new Date() },
    });
    await this.audit(actorId, 'announcement.archive', 'Announcement', id);
    return updated;
  }

  async deleteAnnouncement(actorId: string, id: string) {
    const current = await this.prisma.announcement.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Announcement not found.');
    if (current.state !== AnnouncementState.DRAFT) {
      throw new ForbiddenException('Only draft announcements can be deleted. Archive published announcements instead.');
    }
    await this.prisma.announcement.delete({ where: { id } });
    await this.audit(actorId, 'announcement.delete', 'Announcement', id);
    return { success: true };
  }

  async listEvents(page: number) {
    return this.prisma.event.findMany({
      include: { category: true, _count: { select: { registrations: true } } },
      orderBy: { startsAt: 'desc' },
      skip: (page - 1) * 25,
      take: 25,
    });
  }

  getEvent(id: string) {
    return this.prisma.event.findUniqueOrThrow({
      where: { id },
      include: { category: true, _count: { select: { registrations: true } } },
    });
  }

  listEventCategories() {
    return this.prisma.eventCategory.findMany({ include: { _count: { select: { events: true } } }, orderBy: { name: 'asc' } });
  }

  async createEventCategory(actorId: string, name: string) {
    const category = await this.prisma.eventCategory.create({ data: { name: name.trim() } });
    await this.audit(actorId, 'event-category.create', 'EventCategory', category.id);
    return category;
  }

  async renameEventCategory(actorId: string, id: string, name: string) {
    const category = await this.prisma.eventCategory.update({ where: { id }, data: { name: name.trim() } });
    await this.audit(actorId, 'event-category.rename', 'EventCategory', id, { name });
    return category;
  }

  async deleteEventCategory(actorId: string, id: string) {
    await this.prisma.eventCategory.delete({ where: { id } });
    await this.audit(actorId, 'event-category.delete', 'EventCategory', id);
    return { success: true };
  }

  async createEvent(actorId: string, input: {
    title: string; description: string; venue?: string; posterUrl?: string; startsAt: string; endsAt?: string;
    registrationDeadline?: string; capacity?: number; categoryId?: string;
  }) {
    this.validateEventDates(input.startsAt, input.endsAt, input.registrationDeadline);
    const data = this.eventData(input);
    const created = await this.prisma.event.create({ data });
    await this.audit(actorId, 'event.create', 'Event', created.id, { state: created.state });
    return created;
  }

  async updateEvent(actorId: string, id: string, input: {
    title?: string; description?: string; venue?: string; posterUrl?: string; startsAt?: string; endsAt?: string;
    registrationDeadline?: string; capacity?: number; categoryId?: string;
  }) {
    const current = await this.prisma.event.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Event not found.');
    if (current.state === EventState.CANCELLED || current.state === EventState.ARCHIVED) {
      throw new ForbiddenException('Cancelled or archived events cannot be edited.');
    }
    const startsAt = input.startsAt ? new Date(input.startsAt) : current.startsAt;
    const endsAt = input.endsAt ? new Date(input.endsAt) : current.endsAt?.toISOString();
    const registrationDeadline = input.registrationDeadline ? new Date(input.registrationDeadline) : current.registrationDeadline?.toISOString();
    this.validateEventDates(startsAt, endsAt, registrationDeadline);
    if (input.capacity !== undefined && input.capacity !== null) {
      const registrations = await this.prisma.eventRegistration.count({ where: { eventId: id, status: 'REGISTERED' } });
      if (input.capacity < registrations) {
        throw new ForbiddenException(`Capacity cannot be lower than the ${registrations} existing registrations.`);
      }
    }
    const data: Prisma.EventUpdateInput = {
      title: input.title,
      description: input.description,
      venue: input.venue,
      posterUrl: input.posterUrl,
      startsAt: input.startsAt ? new Date(input.startsAt) : undefined,
      endsAt: input.endsAt ? new Date(input.endsAt) : undefined,
      registrationDeadline: input.registrationDeadline ? new Date(input.registrationDeadline) : undefined,
      capacity: input.capacity,
      category: input.categoryId ? { connect: { id: input.categoryId } } : undefined,
    };
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.event.update({ where: { id }, data });
      await tx.administrativeAuditLog.create({
        data: { actorId, action: 'event.update', entityType: 'Event', entityId: id, details: input },
      });
      if (current.state === EventState.PUBLISHED) {
        await tx.outboxEvent.create({
          data: { eventType: 'event.updated', aggregateId: id, payload: { eventId: id, audience: 'ALL' } },
        });
      }
      return updated;
    });
  }

  async setEventState(actorId: string, id: string, state: EventState) {
    const data = state === EventState.CANCELLED
      ? { state, cancelledAt: new Date() }
      : { state, cancelledAt: null };
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.event.update({ where: { id }, data });
      await tx.administrativeAuditLog.create({
        data: { actorId, action: `event.${state.toLowerCase()}`, entityType: 'Event', entityId: id },
      });
      if (state === EventState.PUBLISHED) {
        await tx.outboxEvent.create({
          data: { eventType: 'event.published', aggregateId: id, payload: { eventId: id, audience: 'ALL' } },
        });
      } else if (state === EventState.CANCELLED) {
        await tx.outboxEvent.create({
          data: { eventType: 'event.cancelled', aggregateId: id, payload: { eventId: id, audience: 'ALL' } },
        });
      }
      return updated;
    });
  }

  async eventRegistrations(id: string) {
    const event = await this.prisma.event.findUnique({ where: { id }, select: { id: true } });
    if (!event) throw new NotFoundException('Event not found.');
    return this.prisma.eventRegistration.findMany({
      where: { eventId: id },
      include: { user: { select: { id: true, email: true, username: true, profile: { select: { displayName: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  listUsers(page: number, status?: MembershipStatus) {
    return this.prisma.user.findMany({
      where: status ? { status } : undefined,
      select: {
        id: true, email: true, username: true, status: true, createdAt: true,
        profile: { select: { displayName: true, course: true, academicYear: true } },
        roles: { select: { role: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 25,
      take: 25,
    });
  }

  async setMembership(actorId: string, id: string, status: MembershipStatus) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!user) throw new NotFoundException('Member not found.');
    const updated = await this.prisma.user.update({ where: { id }, data: { status }, select: { id: true, status: true } });
    if (status === MembershipStatus.SUSPENDED) {
      await this.prisma.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await this.audit(actorId, `user.membership.${status.toLowerCase()}`, 'User', id);
    return updated;
  }

  async assignRole(actorId: string, id: string, role: RoleName) {
    if (id === actorId && role === RoleName.SUPER_ADMIN) {
      throw new ForbiddenException('You cannot assign yourself an additional super-administrator role.');
    }
    const target = await this.prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!target) throw new NotFoundException('Member not found.');
    await this.prisma.userRole.upsert({
      where: { userId_role: { userId: id, role } },
      create: { userId: id, role },
      update: {},
    });
    await this.audit(actorId, `user.role.assign.${role.toLowerCase()}`, 'User', id);
    return { userId: id, role };
  }

  async removeRole(actorId: string, id: string, role: RoleName) {
    if (id === actorId) throw new ForbiddenException('You cannot remove your own administrative role.');
    const target = await this.prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!target) throw new NotFoundException('Member not found.');
    await this.prisma.userRole.deleteMany({ where: { userId: id, role } });
    await this.audit(actorId, `user.role.remove.${role.toLowerCase()}`, 'User', id);
    return { success: true };
  }

  async reports() {
    const [users, posts] = await Promise.all([
      this.prisma.userReport.findMany({
        where: { status: 'OPEN' },
        include: { reporter: { select: { id: true, username: true } }, reportedUser: { select: { id: true, username: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.forumReport.findMany({
        where: { status: 'OPEN' },
        include: { post: { select: { id: true, title: true, body: true } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    return { users, posts };
  }

  async moderatePost(actorId: string, postId: string, remove: boolean) {
    const post = await this.prisma.forumPost.findUnique({ where: { id: postId }, select: { id: true } });
    if (!post) throw new NotFoundException('Forum post not found.');
    const result = await this.prisma.forumPost.update({
      where: { id: postId },
      data: { deletedAt: remove ? new Date() : null },
    });
    await this.audit(actorId, remove ? 'forum.post.remove' : 'forum.post.restore', 'ForumPost', postId);
    return result;
  }

  async resolveReport(actorId: string, reportId: string, type: 'user' | 'post') {
    const now = new Date();
    const updated = type === 'user'
      ? await this.prisma.userReport.update({ where: { id: reportId }, data: { status: 'RESOLVED', resolvedAt: now } })
      : await this.prisma.forumReport.update({ where: { id: reportId }, data: { status: 'RESOLVED', resolvedAt: now } });
    await this.audit(actorId, `report.resolve.${type}`, type === 'user' ? 'UserReport' : 'ForumReport', reportId);
    return updated;
  }

  async broadcast(actorId: string, title: string, body: string, audience = 'ALL') {
    const recipients = await this.prisma.user.findMany({
      where: {
        status: MembershipStatus.VERIFIED,
        ...(audience === 'ALL' ? {} : { roles: { some: { role: audience as RoleName } } }),
      },
      select: { id: true },
    });
    const created = await this.prisma.notification.createMany({
      data: recipients.map(({ id }) => ({ userId: id, title, body })),
    });
    await this.audit(actorId, 'notification.broadcast', 'Notification', 'broadcast', { audience, recipientCount: created.count });
    return { queued: created.count };
  }

  private eventData(input: {
    title: string; description: string; venue?: string; posterUrl?: string; startsAt: string; endsAt?: string;
    registrationDeadline?: string; capacity?: number; categoryId?: string;
  }) {
    return {
      ...input,
      startsAt: new Date(input.startsAt),
      endsAt: input.endsAt ? new Date(input.endsAt) : undefined,
      registrationDeadline: input.registrationDeadline ? new Date(input.registrationDeadline) : undefined,
    };
  }

  private validateEventDates(startsAtInput: string | Date, endsAtInput?: string | Date | null, deadlineInput?: string | Date | null) {
    const startsAt = new Date(startsAtInput);
    const endsAt = endsAtInput ? new Date(endsAtInput) : undefined;
    const deadline = deadlineInput ? new Date(deadlineInput) : undefined;
    if (Number.isNaN(startsAt.getTime()) || (endsAt && Number.isNaN(endsAt.getTime())) || (deadline && Number.isNaN(deadline.getTime()))) {
      throw new ForbiddenException('Event dates are invalid.');
    }
    if (endsAt && endsAt <= startsAt) throw new ForbiddenException('Event end time must be after its start time.');
    if (deadline && deadline > startsAt) throw new ForbiddenException('Registration deadline must be before the event starts.');
  }

  private audit(actorId: string, action: string, entityType: string, entityId: string, details?: object) {
    return this.prisma.administrativeAuditLog.create({
      data: { actorId, action, entityType, entityId, details: details ? { ...details } : undefined },
    });
  }
}
