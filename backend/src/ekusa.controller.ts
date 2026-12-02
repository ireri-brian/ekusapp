import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsString, IsUUID, Length } from 'class-validator';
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

@Controller()
export class EkusaController {
  constructor(private readonly ekusa: EkusaService, private readonly messaging: MessagingGateway) {}

  @Get('home')
  home() { return this.ekusa.home(); }

  @Get('announcements')
  announcements() { return this.ekusa.announcementFeed(); }

  @Get('events')
  events() { return this.ekusa.eventFeed(); }

  @Get('forum/posts')
  forum() { return this.ekusa.forumFeed(); }

  @UseGuards(AuthGuard, VerifiedMemberGuard)
  @Get('conversations')
  conversations(@Req() req: Request) {
    return this.ekusa.conversations(req.user!.id);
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
