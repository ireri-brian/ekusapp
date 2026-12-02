import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { RoleName } from '@prisma/client';
import { Request } from 'express';
import { verify } from 'jsonwebtoken';
import { PrismaService } from './prisma.service';

interface AccessClaims {
  sub: string;
  sid: string;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const token = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!token || !secret) throw new UnauthorizedException('Sign in is required.');

    let claims: AccessClaims;
    try {
      claims = verify(token, secret, {
        issuer: 'ekusa-api',
        audience: 'ekusa-clients',
      }) as AccessClaims;
    } catch (error) {
      throw new UnauthorizedException('Access token is invalid or expired.');
    }
    if (!claims.sub || !claims.sid) throw new UnauthorizedException('Access token is malformed.');
    const session = await this.prisma.userSession.findFirst({
      where: {
        id: claims.sid,
        userId: claims.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: { include: { roles: true } } },
    });
    if (!session || session.user.status === 'SUSPENDED') {
      throw new UnauthorizedException('Session is no longer valid.');
    }
    request.user = {
      id: session.userId,
      sessionId: session.id,
      roles: session.user.roles.map(({ role }) => role),
      status: session.user.status,
    };
    return true;
  }
}

export function hasAnyRole(roles: RoleName[], required: RoleName[]) {
  return required.some((role) => roles.includes(role));
}
