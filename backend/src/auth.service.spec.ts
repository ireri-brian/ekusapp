import { ForbiddenException } from '@nestjs/common';
import { MembershipStatus, RoleName } from '@prisma/client';
import { hash } from 'argon2';
import { verify } from 'jsonwebtoken';
import { AuthService } from './auth.service';
import { PrismaService } from './prisma.service';

describe('AuthService', () => {
  const prisma = {
    user: { findFirst: jest.fn(), create: jest.fn(), findUnique: jest.fn() },
    userSession: { create: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn() },
  };
  const service = new AuthService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-characters';
  });

  it('automatically verifies new students and assigns only the student role', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }) => ({
      id: 'student-id',
      email: data.email,
      username: data.username,
      status: data.status,
    }));

    const result = await service.register({
      email: 'STUDENT@example.edu',
      username: 'student01',
      password: 'a-secure-password',
      displayName: 'Student One',
    });

    expect(result.status).toBe(MembershipStatus.VERIFIED);
    expect(prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: MembershipStatus.VERIFIED,
        roles: { create: { role: RoleName.STUDENT } },
      }),
    }));
  });

  it('refuses logins for suspended accounts', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'student-id',
      email: 'student@example.edu',
      username: 'student01',
      passwordHash: await hash('pass'),
      status: MembershipStatus.SUSPENDED,
      roles: [{ role: RoleName.STUDENT }],
    });

    await expect(service.login('student@example.edu', 'pass')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.userSession.create).not.toHaveBeenCalled();
  });

  it('issues a short-lived access token and an opaque refresh token', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'admin-id',
      email: 'admin@example.edu',
      username: 'admin01',
      passwordHash: await hash('correct-password'),
      status: MembershipStatus.VERIFIED,
      roles: [{ role: RoleName.ADMIN }],
    });
    prisma.userSession.create.mockResolvedValue({ id: 'session-id' });

    const result = await service.login('admin01', 'correct-password');

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { username: 'admin01' },
      include: { roles: true },
    });
    expect(result.tokenType).toBe('Bearer');
    expect(result.refreshToken).toMatch(/^session-id\./);
    expect(result.membershipStatus).toBe(MembershipStatus.VERIFIED);
    expect(result.roles).toContain(RoleName.ADMIN);
    expect(verify(result.accessToken, process.env.JWT_ACCESS_SECRET!, {
      issuer: 'ekusa-api',
      audience: 'ekusa-clients',
    })).toMatchObject({ sub: 'admin-id', sid: 'session-id' });
  });
});
