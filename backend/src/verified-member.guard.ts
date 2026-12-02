import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { MembershipStatus } from '@prisma/client';
import { Request } from 'express';

@Injectable()
export class VerifiedMemberGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.user?.status !== MembershipStatus.VERIFIED) {
      throw new ForbiddenException('Your EKUSA membership must be verified to use this feature.');
    }
    return true;
  }
}
