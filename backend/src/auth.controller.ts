import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { LoginDto, RefreshDto, RegisterDto } from './auth.dto';
import { ChangePasswordDto } from './profile.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Body() body: RegisterDto) {
    return this.auth.register(body);
  }

  @Post('login')
  login(@Body() body: LoginDto) {
    const identifier = body.username || body.email;
    if (!identifier) throw new BadRequestException('Username is required.');
    return this.auth.login(identifier, body.password);
  }

  @Post('refresh')
  refresh(@Body() body: RefreshDto) {
    return this.auth.refresh(body.refreshToken);
  }

  @UseGuards(AuthGuard)
  @Post('logout')
  logout(@Req() request: Request) {
    return this.auth.logout(request.user!.sessionId);
  }

  @UseGuards(AuthGuard)
  @Post('password')
  changePassword(@Req() request: Request, @Body() body: ChangePasswordDto) {
    return this.auth.changePassword(request.user!.id, body.currentPassword, body.newPassword, request.user!.sessionId);
  }

  @UseGuards(AuthGuard)
  @Get('sessions')
  sessions(@Req() request: Request) {
    return this.auth.listSessions(request.user!.id);
  }

  @UseGuards(AuthGuard)
  @Delete('sessions/:id')
  revokeSession(@Req() request: Request, @Param('id') id: string) {
    return this.auth.revokeSession(request.user!.id, id);
  }
}
