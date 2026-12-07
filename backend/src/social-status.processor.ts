import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SocialService } from './social.service';

@Injectable()
export class SocialStatusProcessor {
  constructor(private readonly social: SocialService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  purgeExpiredStatuses() {
    return this.social.purgeExpiredStatuses();
  }
}
