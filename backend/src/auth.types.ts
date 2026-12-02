import { MembershipStatus, RoleName } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  sessionId: string;
  roles: RoleName[];
  status: MembershipStatus;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
