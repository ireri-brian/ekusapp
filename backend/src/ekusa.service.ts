import { Injectable } from '@nestjs/common';

@Injectable()
export class EkusaService {
  private readonly announcementRows = [
    { id: 'ann-1', title: 'EKUSA General Meeting', body: 'Join the EKUSA executive team for a community briefing and open discussion.', publishedAt: new Date().toISOString() },
  ];
  private readonly eventRows = [
    { id: 'evt-1', title: 'Innovation Showcase', venue: 'Chandaria Hall', startsAt: new Date(Date.now() + 86400000 * 7).toISOString(), capacity: 250 },
  ];
  private readonly conversationRows = [
    { id: 'conv-1', name: 'Brian Mwangi', preview: 'See you at the showcase!', unread: 2 },
  ];
  private readonly forumRows = [
    { id: 'post-1', title: 'Project partner search', body: 'Looking for teammates for the innovation challenge.', category: 'Technology' },
  ];

  health() {
    return { status: 'ok', database: process.env.DATABASE_URL ? 'configured' : 'not-configured', timestamp: new Date().toISOString() };
  }
  home() {
    return { announcements: this.announcementRows, events: this.eventRows, discussions: this.forumRows };
  }
  announcements() { return this.announcementRows; }
  events() { return this.eventRows; }
  conversations() { return this.conversationRows; }
  forum() { return this.forumRows; }
  discover() {
    return [
      { id: 'student-1', name: 'Brian Mwangi', department: 'Information Technology', year: 'Year 3' },
      { id: 'student-2', name: 'Faith Wanjiku', department: 'Civil Engineering', year: 'Year 2' },
    ];
  }
  registerEvent(id: string) { return { eventId: id, status: 'registered' }; }
  sendMessage(body: { conversationId: string; text: string }) {
    return { id: `msg-${Date.now()}`, ...body, status: 'sent', sentAt: new Date().toISOString() };
  }
  connectAction(id: string, type: 'like' | 'pass') {
    return { id: `action-${Date.now()}`, profileId: id, type, matched: false };
  }
}
