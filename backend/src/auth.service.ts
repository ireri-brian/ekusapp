import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { MembershipStatus, RoleName } from '@prisma/client';
import { hash, verify } from 'argon2';
import { randomBytes } from 'node:crypto';
import { sign } from 'jsonwebtoken';
import { PrismaService } from './prisma.service';

const REFRESH_LIFETIME_DAYS = 30;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(input: { email: string; username: string; password: string; displayName: string; course?: string }) {
    const email = input.email.trim().toLowerCase();
    const username = input.username.trim();
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true, username: true },
    });
    if (existing) throw new ConflictException('That email or username is already registered.');

    const user = await this.prisma.user.create({
      data: {
        email,
        username,
        passwordHash: await hash(input.password, { type: 2 }),
        status: MembershipStatus.VERIFIED,
        roles: { create: { role: RoleName.STUDENT } },
        profile: {
          create: {
            displayName: input.displayName.trim(),
            course: input.course?.trim(),
            interests: [],
          },
        },
      },
      select: { id: true, email: true, username: true, status: true },
    });

    return { ...user, message: 'Your EKUSA account is active. You can sign in now.' };
  }

  async login(identifierInput: string, password: string) {
    const identifier = identifierInput.trim();
    const user = identifier.includes('@')
      ? await this.prisma.user.findFirst({
        where: { email: identifier.toLowerCase() },
        include: { roles: true },
      })
      : await this.prisma.user.findUnique({
        where: { username: identifier },
        include: { roles: true },
      });
    if (!user || !(await verify(user.passwordHash, password))) {
      throw new UnauthorizedException('Username or password is incorrect.');
    }
    if (user.status === MembershipStatus.SUSPENDED) {
      throw new ForbiddenException('This account has been suspended. Contact EKUSA administration.');
    }
    return this.createSession(user.id, user.status, user.roles.map((item) => item.role));
  }

  async refresh(rawToken: string) {
    const separator = rawToken.indexOf('.');
    if (separator <= 0) throw new UnauthorizedException('Refresh token is invalid.');
    const sessionId = rawToken.slice(0, separator);
    const secret = rawToken.slice(separator + 1);
    if (secret.length < 40) throw new UnauthorizedException('Refresh token is invalid.');

    const session = await this.prisma.userSession.findFirst({
      where: { id: sessionId, revokedAt: null, expiresAt: { gt: new Date() } },
      include: { user: { include: { roles: true } } },
    });
    if (!session || session.user.status === MembershipStatus.SUSPENDED) {
      throw new UnauthorizedException('Refresh session is expired or revoked.');
    }
    if (!(await verify(session.refreshHash, secret))) {
      await this.prisma.userSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token is invalid or has already been rotated.');
    }

    const nextSecret = randomBytes(48).toString('base64url');
    const nextHash = await hash(nextSecret, { type: 2 });
    const rotated = await this.prisma.userSession.updateMany({
      where: { id: session.id, refreshHash: session.refreshHash, revokedAt: null },
      data: {
        refreshHash: nextHash,
        expiresAt: new Date(Date.now() + REFRESH_LIFETIME_DAYS * 86400000),
      },
    });
    if (rotated.count !== 1) throw new UnauthorizedException('Refresh token has already been used.');

    return this.tokens(session.userId, session.id, session.user.status, session.user.roles.map((item) => item.role), nextSecret);
  }

  async logout(sessionId: string) {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  async listSessions(userId: string) {
    return this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeSession(userId: string, sessionId: string) {
    const result = await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!result.count) throw new UnauthorizedException('Session was not found or was already revoked.');
    return { success: true };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string, currentSessionId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
    if (!user || !(await verify(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hash(newPassword, { type: 2 }) },
    });
    await this.prisma.userSession.updateMany({
      where: { userId, id: { not: currentSessionId }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  async revokeAll(userId: string) {
    await this.prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  private async createSession(userId: string, status: MembershipStatus, roles: RoleName[]) {
    const rawSecret = randomBytes(48).toString('base64url');
    const session = await this.prisma.userSession.create({
      data: {
        userId,
        refreshHash: await hash(rawSecret, { type: 2 }),
        expiresAt: new Date(Date.now() + REFRESH_LIFETIME_DAYS * 86400000),
      },
      select: { id: true },
    });
    return this.tokens(userId, session.id, status, roles, rawSecret);
  }

  private tokens(userId: string, sessionId: string, status: MembershipStatus, roles: RoleName[], refreshSecret: string) {
    const accessSecret = process.env.JWT_ACCESS_SECRET;
    if (!accessSecret || accessSecret.length < 32) {
      throw new Error('JWT_ACCESS_SECRET must be set to a random value of at least 32 characters.');
    }
    const accessToken = sign({ sid: sessionId }, accessSecret, {
      subject: userId,
      expiresIn: '15m',
      issuer: 'ekusa-api',
      audience: 'ekusa-clients',
    });
    return {
      accessToken,
      refreshToken: `${sessionId}.${refreshSecret}`,
      tokenType: 'Bearer',
      expiresIn: 900,
      membershipStatus: status,
      roles,
    };
  }
}
