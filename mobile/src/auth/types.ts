export type MembershipStatus = 'PENDING' | 'VERIFIED' | 'SUSPENDED';

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  membershipStatus: MembershipStatus;
  roles: string[];
};

export type UserProfile = {
  id: string;
  email: string;
  username: string;
  status: MembershipStatus;
  createdAt: string;
  profile: {
    displayName: string;
    bio: string | null;
    instagramHandle: string | null;
    tiktokHandle: string | null;
    course: string | null;
    academicYear: string | null;
    avatarUrl: string | null;
    interests: string[];
    isDiscoverable: boolean;
  } | null;
  roles: { role: string }[];
};

export type RegisterInput = {
  email: string;
  username: string;
  password: string;
  displayName: string;
  course?: string;
};
