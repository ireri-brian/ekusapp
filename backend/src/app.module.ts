import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { EkusaController } from './ekusa.controller';
import { EkusaService } from './ekusa.service';
import { MessagingGateway } from './messaging.gateway';

@Module({
  imports: [],
  controllers: [AppController, EkusaController],
  providers: [AppService, EkusaService, MessagingGateway],
})
export class AppModule {}
