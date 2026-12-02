import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EventState, MembershipStatus, Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

type PublishPayload = {
  announcementId?: string;
  eventId?: string;
  audience?: string;
};

@Injectable()
export class OutboxProcessor {
  private readonly logger = new Logger(OutboxProcessor.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async publishScheduledAnnouncements() {
    const now = new Date();
    const due = await this.prisma.announcement.findMany({
      where: { state: 'SCHEDULED', scheduledAt: { lte: now } },
      select: { id: true, targetAudience: true },
      take: 100,
      orderBy: { scheduledAt: 'asc' },
    });

    for (const announcement of due) {
      await this.prisma.$transaction(async (tx) => {
        const published = await tx.announcement.updateMany({
          where: { id: announcement.id, state: 'SCHEDULED', scheduledAt: { lte: now } },
          data: { state: 'PUBLISHED', publishedAt: now, scheduledAt: null },
        });
        if (!published.count) return;
        const outbox = await tx.outboxEvent.create({
          data: {
            eventType: 'announcement.published',
            aggregateId: announcement.id,
            payload: { announcementId: announcement.id, audience: announcement.targetAudience },
          },
        });
        this.logger.log(`Published scheduled announcement ${announcement.id} through outbox ${outbox.id}.`);
      });
    }
  }

  @Cron(CronExpression.EVERY_10_SECONDS)
  async processOutbox() {
    const now = new Date();
    const pending = await this.prisma.outboxEvent.findMany({
      where: { processedAt: null, availableAt: { lte: now } },
      orderBy: { createdAt: 'asc' },
      take: 25,
    });

    for (const event of pending) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.outboxEvent.updateMany({
            where: {
              id: event.id,
              processedAt: null,
              OR: [{ lockedAt: null }, { lockedAt: { lt: new Date(Date.now() - 60000) } }],
            },
            data: { lockedAt: new Date(), attempts: { increment: 1 } },
          });
          if (!claimed.count) return;

          const payload = event.payload as PublishPayload;
          if (event.eventType.startsWith('announcement.') && payload.announcementId) {
            const announcement = await tx.announcement.findUnique({
              where: { id: payload.announcementId },
              select: { title: true, body: true, state: true },
            });
            if (announcement?.state === 'PUBLISHED') {
              const recipients = await this.recipients(tx, payload.audience, 'announcements');
              await tx.notification.createMany({
                data: recipients.map(({ id }) => ({
                  userId: id,
                  sourceKey: `${event.id}:${id}`,
                  title: event.eventType === 'announcement.published' ? announcement.title : `Announcement updated: ${announcement.title}`,
                  body: announcement.body.slice(0, 1000),
                })),
                skipDuplicates: true,
              });
            }
          } else if (event.eventType.startsWith('event.') && payload.eventId) {
            const eventRecord = await tx.event.findUnique({
              where: { id: payload.eventId },
              select: { title: true, startsAt: true, state: true },
            });
            if (eventRecord && (eventRecord.state === EventState.PUBLISHED || event.eventType === 'event.cancelled')) {
              const recipients = await this.recipients(tx, payload.audience, 'events');
              const date = eventRecord.startsAt.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' });
              await tx.notification.createMany({
                data: recipients.map(({ id }) => ({
                  userId: id,
                  sourceKey: `${event.id}:${id}`,
                  title: event.eventType === 'event.published'
                    ? `New event: ${eventRecord.title}`
                    : event.eventType === 'event.cancelled'
                      ? `Event cancelled: ${eventRecord.title}`
                      : `Event updated: ${eventRecord.title}`,
                  body: event.eventType === 'event.cancelled' ? 'This event has been cancelled.' : `Join us on ${date}.`,
                })),
                skipDuplicates: true,
              });
            }
          }

          await tx.outboxEvent.update({
            where: { id: event.id },
            data: { processedAt: new Date(), lockedAt: null, lastError: null },
          });
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown outbox processing error';
        this.logger.error(`Outbox event ${event.id} failed: ${message}`);
        const retryDelayMs = Math.min(60 * 60 * 1000, 1000 * 2 ** Math.min(event.attempts, 12));
        await this.prisma.outboxEvent.updateMany({
          where: { id: event.id, processedAt: null },
          data: { lockedAt: null, availableAt: new Date(Date.now() + retryDelayMs), lastError: message.slice(0, 1000) },
        });
      }
    }
  }

  private recipients(
    tx: Prisma.TransactionClient,
    audience: string | undefined,
    preference: 'announcements' | 'events',
  ) {
    const roleFilter = audience && audience !== 'ALL' && audience !== 'VERIFIED'
      ? { roles: { some: { role: audience as Prisma.EnumRoleNameFilter['equals'] } } }
      : {};
    return tx.user.findMany({
      where: { status: MembershipStatus.VERIFIED, ...roleFilter },
      select: {
        id: true,
        notificationPreferences: { select: { announcements: true, events: true } },
      },
    }).then(users => users.filter(user => user.notificationPreferences?.[preference] !== false));
  }
}
