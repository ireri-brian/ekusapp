import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { EkusaController } from './ekusa.controller';
import { EkusaService } from './ekusa.service';
import { MessagingGateway } from './messaging.gateway';
import { PrismaService } from './prisma.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { RolesGuard } from './roles.guard';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { VerifiedMemberGuard } from './verified-member.guard';
import { ProfilesController } from './profiles.controller';
import { MediaController } from './media.controller';
import { ImageStorageService } from './image-storage.service';
import { ScheduleModule } from '@nestjs/schedule';
import { OutboxProcessor } from './outbox.processor';

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [AppController, EkusaController, AuthController, AdminController, ProfilesController, MediaController],
  providers: [
    AppService,
    EkusaService,
    MessagingGateway,
    PrismaService,
    AuthService,
    AuthGuard,
    RolesGuard,
    VerifiedMemberGuard,
    OutboxProcessor,
    AdminService,
    ImageStorageService,
  ],
})
export class AppModule {}
