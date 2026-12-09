import { BadRequestException, Body, Controller, Delete, Get, Param, ParseEnumPipe, ParseIntPipe, Patch, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { EventState, MembershipStatus, RoleName } from '@prisma/client';
import type { Express, Request } from 'express';
import { AuthGuard } from './auth.guard';
import { ImageStorageService } from './image-storage.service';
import { ReleaseStorageService } from './release-storage.service';
import {
  BroadcastDto,
  AnnouncementScheduleDto,
  CreateAnnouncementDto,
  CreateEventDto,
  EventCategoryDto,
  EventStateDto,
  MembershipDto,
  RoleDto,
  UpdateAnnouncementDto,
  UpdateEventDto,
} from './admin.dto';
import { AdminService } from './admin.service';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';

@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)
@Roles(RoleName.ADMIN, RoleName.SUPER_ADMIN)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly images: ImageStorageService,
    private readonly releases: ReleaseStorageService,
  ) {}
  private actor(req: Request) { return req.user!.id; }

  @Get('dashboard')
  dashboard() { return this.admin.dashboard(); }

  @Get('announcements')
  announcements(@Query('page', new ParseIntPipe({ optional: true })) page = 1) {
    return this.admin.listAnnouncements(Math.max(page, 1));
  }

  @Post('announcements')
  createAnnouncement(@Req() req: Request, @Body() body: CreateAnnouncementDto) {
    return this.admin.createAnnouncement(this.actor(req), body);
  }

  @Post('announcements/image')
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (_request, file, callback) => callback(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
  }))
  async uploadAnnouncementImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose a JPEG, PNG, or WebP announcement image up to 5 MB.');
    const stored = await this.images.storeImage('announcements', file);
    return { imageUrl: stored.url };
  }

  @Get('releases/android')
  latestAndroidRelease() {
    return this.releases.getLatestAndroidApk();
  }

  @Post('releases/android')
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 200 * 1024 * 1024, files: 1 },
    fileFilter: (_request, file, callback) => callback(
      null,
      file.originalname.toLowerCase().endsWith('.apk') &&
        ['application/vnd.android.package-archive', 'application/octet-stream'].includes(file.mimetype),
    ),
  }))
  async uploadAndroidRelease(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose an Android APK file up to 200 MB.');
    return this.releases.storeLatestAndroidApk(file);
  }

  @Patch('announcements/:id')
  updateAnnouncement(@Req() req: Request, @Param('id') id: string, @Body() body: UpdateAnnouncementDto) {
    return this.admin.updateAnnouncement(this.actor(req), id, body);
  }

  @Post('announcements/:id/publish')
  publishAnnouncement(@Req() req: Request, @Param('id') id: string, @Body() body: AnnouncementScheduleDto) {
    return this.admin.publishAnnouncement(this.actor(req), id, body?.scheduledAt);
  }

  @Post('announcements/:id/archive')
  archiveAnnouncement(@Req() req: Request, @Param('id') id: string) {
    return this.admin.archiveAnnouncement(this.actor(req), id);
  }

  @Delete('announcements/:id')
  deleteAnnouncement(@Req() req: Request, @Param('id') id: string) {
    return this.admin.deleteAnnouncement(this.actor(req), id);
  }

  @Get('events')
  events(@Query('page', new ParseIntPipe({ optional: true })) page = 1) {
    return this.admin.listEvents(Math.max(page, 1));
  }

  @Get('events/:id')
  getEvent(@Param('id') id: string) {
    return this.admin.getEvent(id);
  }

  @Get('event-categories')
  eventCategories() { return this.admin.listEventCategories(); }

  @Post('event-categories')
  createEventCategory(@Req() req: Request, @Body() body: EventCategoryDto) {
    return this.admin.createEventCategory(this.actor(req), body.name);
  }

  @Patch('event-categories/:id')
  renameEventCategory(@Req() req: Request, @Param('id') id: string, @Body() body: EventCategoryDto) {
    return this.admin.renameEventCategory(this.actor(req), id, body.name);
  }

  @Delete('event-categories/:id')
  deleteEventCategory(@Req() req: Request, @Param('id') id: string) {
    return this.admin.deleteEventCategory(this.actor(req), id);
  }

  @Post('events')
  createEvent(@Req() req: Request, @Body() body: CreateEventDto) {
    return this.admin.createEvent(this.actor(req), body);
  }

  @Patch('events/:id')
  updateEvent(@Req() req: Request, @Param('id') id: string, @Body() body: UpdateEventDto) {
    return this.admin.updateEvent(this.actor(req), id, body);
  }

  @Patch('events/:id/state')
  setEventState(@Req() req: Request, @Param('id') id: string, @Body() body: EventStateDto) {
    return this.admin.setEventState(this.actor(req), id, body.state);
  }

  @Get('events/:id/registrations')
  eventRegistrations(@Param('id') id: string) {
    return this.admin.eventRegistrations(id);
  }

  @Get('users')
  users(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('status', new ParseEnumPipe(MembershipStatus, { optional: true })) status?: MembershipStatus,
  ) {
    return this.admin.listUsers(Math.max(page, 1), status);
  }

  @Patch('users/:id/membership')
  setMembership(@Req() req: Request, @Param('id') id: string, @Body() body: MembershipDto) {
    return this.admin.setMembership(this.actor(req), id, body.status);
  }

  @Roles(RoleName.SUPER_ADMIN)
  @Post('users/:id/roles')
  assignRole(@Req() req: Request, @Param('id') id: string, @Body() body: RoleDto) {
    return this.admin.assignRole(this.actor(req), id, body.role);
  }

  @Roles(RoleName.SUPER_ADMIN)
  @Delete('users/:id/roles/:role')
  removeRole(
    @Req() req: Request,
    @Param('id') id: string,
    @Param('role', new ParseEnumPipe(RoleName)) role: RoleName,
  ) {
    return this.admin.removeRole(this.actor(req), id, role);
  }

  @Get('reports')
  reports() { return this.admin.reports(); }

  @Post('forum/posts/:id/remove')
  removePost(@Req() req: Request, @Param('id') id: string) {
    return this.admin.moderatePost(this.actor(req), id, true);
  }

  @Post('forum/posts/:id/restore')
  restorePost(@Req() req: Request, @Param('id') id: string) {
    return this.admin.moderatePost(this.actor(req), id, false);
  }

  @Post('reports/:type/:id/resolve')
  resolveReport(
    @Req() req: Request,
    @Param('id') id: string,
    @Param('type') type: 'user' | 'post',
  ) {
    return this.admin.resolveReport(this.actor(req), id, type);
  }

  @Post('notifications/broadcast')
  broadcast(@Req() req: Request, @Body() body: BroadcastDto) {
    return this.admin.broadcast(this.actor(req), body.title, body.body, body.audience);
  }
}
