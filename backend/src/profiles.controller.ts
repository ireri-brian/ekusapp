import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard } from './auth.guard';
import { PrismaService } from './prisma.service';
import { UpdateProfileDto } from './profile.dto';
import { VerifiedMemberGuard } from './verified-member.guard';

@Controller('profiles')
@UseGuards(AuthGuard)
export class ProfilesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  me(@Req() req: Request) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: req.user!.id },
      select: {
        id: true, email: true, username: true, status: true, createdAt: true,
        profile: true, roles: { select: { role: true } },
      },
    });
  }

  @Patch('me')
  @UseGuards(VerifiedMemberGuard)
  async update(@Req() req: Request, @Body() body: UpdateProfileDto) {
    const { isDiscoverable, ...profile } = body;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.userProfile.update({
        where: { userId: req.user!.id },
        data: {
          ...profile,
          ...(isDiscoverable === undefined ? {} : { isDiscoverable }),
        },
      });
      if (isDiscoverable !== undefined) {
        await tx.connectPreference.upsert({
          where: { userId: req.user!.id },
          create: {
            userId: req.user!.id,
            isDiscoverable,
            departments: [],
            academicYears: [],
            interests: [],
            goals: [],
          },
          update: { isDiscoverable },
        });
      }
      return updated;
    });
  }
}
