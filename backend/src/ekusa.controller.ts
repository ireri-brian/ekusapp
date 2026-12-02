import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { EkusaService } from './ekusa.service';

@Controller()
export class EkusaController {
  constructor(private readonly ekusa: EkusaService) {}

  @Get('health') health() { return this.ekusa.health(); }
  @Get('home') home() { return this.ekusa.home(); }
  @Get('announcements') announcements() { return this.ekusa.announcements(); }
  @Get('events') events() { return this.ekusa.events(); }
  @Get('conversations') conversations() { return this.ekusa.conversations(); }
  @Get('forum/posts') forum() { return this.ekusa.forum(); }
  @Get('connect/discover') discover() { return this.ekusa.discover(); }

  @Post('events/:id/register') registerEvent(@Param('id') id: string) {
    return this.ekusa.registerEvent(id);
  }

  @Post('messages') sendMessage(@Body() body: { conversationId: string; text: string }) {
    return this.ekusa.sendMessage(body);
  }

  @Post('connect/:id/action') connectAction(@Param('id') id: string, @Body() body: { type: 'like' | 'pass' }) {
    return this.ekusa.connectAction(id, body.type);
  }
}
