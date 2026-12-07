import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
import type { Request } from 'express';
import { AuthGuard } from './auth.guard';
import { EkusaService } from './ekusa.service';
import { VerifiedMemberGuard } from './verified-member.guard';
import { MessagingGateway } from './messaging.gateway';

class SendMessageDto {
  @IsUUID()
  conversationId!: string;

  @IsString()
  @Length(1, 4000)
  text!: string;
}

class ConnectActionDto {
  @IsIn(['like', 'pass'])
  type!: 'like' | 'pass';
}

class OpenConversationDto {
  @IsUUID()
  targetUserId!: string;
}

class CreateForumPostDto {
  @IsString()
  @Length(3, 120)
  @Matches(/\S/)
  title!: string;

  @IsString()
  @Length(1, 4000)
  @Matches(/\S/)
  body!: string;

  @IsOptional()
  @IsIn(['General', 'Academic', 'Events', 'Opportunities'])
  category = 'General';
}

class CreateForumCommentDto {
  @IsString()
  @Length(1, 2000)
  @Matches(/\S/)
  body!: string;
}

@Controller()
export class EkusaController {
  constructor(private readonly ekusa: EkusaService, private readonly messaging: MessagingGateway) {}

  @Get('home')
  home() { return this.ekusa.home(); }

  @Get('announcements')
  announcements() { return this.ekusa.announcementFeed(); }

  @Get('events')
  events() { return this.ekusa.eventFeed(); }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Get('forum/posts')
  forum(@Req() req: Request, @Query('category') category?: string) {
    return this.ekusa.forumFeed(50, req.user!.id, category);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Post('forum/posts')
  createForumPost(@Body() body: CreateForumPostDto, @Req() req: Request) {
    return this.ekusa.createForumPost(req.user!.id, body.title, body.body, body.category);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Get('forum/posts/:id/comments')
  forumComments(@Param('id') id: string) {
    return this.ekusa.forumComments(id);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Post('forum/posts/:id/comments')
  createForumComment(@Param('id') id: string, @Body() body: CreateForumCommentDto, @Req() req: Request) {
    return this.ekusa.createForumComment(req.user!.id, id, body.body);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Post('forum/posts/:id/reaction')
  toggleForumReaction(@Param('id') id: string, @Req() req: Request) {
    return this.ekusa.toggleForumReaction(req.user!.id, id);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Get('conversations')
  conversations(@Req() req: Request) {
    return this.ekusa.conversations(req.user!.id);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Get('conversation-recipients')
  conversationRecipients(@Req() req: Request, @Query('search') search?: string) {
    return this.ekusa.conversationRecipients(req.user!.id, search);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Post('conversations')
  openConversation(@Body() body: OpenConversationDto, @Req() req: Request) {
    return this.ekusa.openConversation(req.user!.id, body.targetUserId);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Get('conversations/:id/messages')
  conversationMessages(@Param('id') id: string, @Query('cursor') cursor: string | undefined, @Req() req: Request) {
    return this.ekusa.conversationMessages(req.user!.id, id, cursor);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Post('conversations/:id/read')
  async markConversationRead(@Param('id') id: string, @Req() req: Request) {
    const userId = req.user!.id;
    const result = await this.ekusa.markConversationRead(userId, id);
    this.messaging.publishConversationRead(id, userId, new Date());
    return result;
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Get('connect/discover')
  discover(@Req() req: Request) {
    return this.ekusa.connectDiscover(req.user!.id);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Post('events/:id/register')
  registerEvent(@Param('id') id: string, @Req() req: Request) {
    return this.ekusa.registerEvent(id, req.user!.id);
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Post('messages')
  sendMessage(@Body() body: SendMessageDto, @Req() req: Request) {
    return this.ekusa.sendMessage(req.user!.id, body.conversationId, body.text).then((message) => {
      this.messaging.publishMessage(message, body.conversationId);
      return message;
    });
  }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Post('connect/:id/action')
  connectAction(@Param('id') id: string, @Body() body: ConnectActionDto, @Req() req: Request) {
    return this.ekusa.connectAction(req.user!.id, id, body.type);
  }
}
