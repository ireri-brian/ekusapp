import { BadRequestException, Body, Controller, Get, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Express, Request } from 'express';
import { AuthGuard } from './auth.guard';
import { ImageStorageService } from './image-storage.service';
import { PrismaService } from './prisma.service';
import { UpdateProfileDto } from './profile.dto';
import { VerifiedMemberGuard } from './verified-member.guard';

@Controller('profiles')
@UseGuards(AuthGuard)
export class ProfilesController {
  constructor(private readonly prisma: PrismaService, private readonly images: ImageStorageService) {}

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

  @Post('me/avatar')
  @UseGuards(VerifiedMemberGuard)
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (_request, file, callback) => callback(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
  }))
  async uploadAvatar(@Req() req: Request, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose a JPEG, PNG, or WebP profile picture up to 5 MB.');
    const stored = await this.images.storeImage('avatars', file);
    return this.prisma.userProfile.update({
      where: { userId: req.user!.id },
      data: { avatarUrl: stored.url },
    });
  }
}
