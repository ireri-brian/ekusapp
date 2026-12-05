import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsString, Length, Matches } from 'class-validator';
import type { Request } from 'express';
import { AuthGuard } from './auth.guard';
import { SocialService } from './social.service';
import { VerifiedMemberGuard } from './verified-member.guard';

class CreateStatusDto {
  @IsString()
  @Length(1, 500)
  @Matches(/\S/)
  text!: string;
}

@Controller('social')
@UseGuards(AuthGuard, VerifiedMemberGuard)
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Get('me')
  summary(@Req() req: Request) {
    return this.social.summary(req.user!.id);
  }

  @Get('discover')
  discover(@Req() req: Request, @Query('search') search?: string) {
    return this.social.discover(req.user!.id, search);
  }

  @Get('users/:userId')
  publicProfile(@Req() req: Request, @Param('userId') userId: string) {
    return this.social.publicProfile(req.user!.id, userId);
  }

  @Get('followers')
  followers(@Req() req: Request) {
    return this.social.followers(req.user!.id);
  }

  @Get('following')
  following(@Req() req: Request) {
    return this.social.following(req.user!.id);
  }

  @Get('stories')
  stories(@Req() req: Request) {
    return this.social.stories(req.user!.id);
  }

  @Post('stories')
  createStatus(@Req() req: Request, @Body() body: CreateStatusDto) {
    return this.social.createStatus(req.user!.id, body.text);
  }

  @Post('stories/:statusId/view')
  markStoryViewed(@Req() req: Request, @Param('statusId') statusId: string) {
    return this.social.markStoryViewed(req.user!.id, statusId);
  }

  @Post('follow/:userId')
  follow(@Req() req: Request, @Param('userId') userId: string) {
    return this.social.follow(req.user!.id, userId);
  }

  @Delete('follow/:userId')
  unfollow(@Req() req: Request, @Param('userId') userId: string) {
    return this.social.unfollow(req.user!.id, userId);
  }
}
