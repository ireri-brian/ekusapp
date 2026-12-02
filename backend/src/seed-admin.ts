import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { MembershipStatus, PrismaClient, RoleName } from '@prisma/client';
import { hash } from 'argon2';

async function seedInitialAdmin() {
  const { DATABASE_URL, INITIAL_ADMIN_EMAIL, INITIAL_ADMIN_USERNAME, INITIAL_ADMIN_PASSWORD, INITIAL_ADMIN_NAME } = process.env;
  if (!DATABASE_URL || !INITIAL_ADMIN_EMAIL || !INITIAL_ADMIN_USERNAME || !INITIAL_ADMIN_PASSWORD || !INITIAL_ADMIN_NAME) {
    throw new Error('Set DATABASE_URL and all INITIAL_ADMIN_* variables before seeding the first admin.');
  }
  if (INITIAL_ADMIN_PASSWORD.length < 16) {
    throw new Error('INITIAL_ADMIN_PASSWORD must contain at least 16 characters.');
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
  try {
    const email = INITIAL_ADMIN_EMAIL.trim().toLowerCase();
    const passwordHash = await hash(INITIAL_ADMIN_PASSWORD, { type: 2 });
    const user = await prisma.user.upsert({
      where: { email },
      create: {
        email,
        username: INITIAL_ADMIN_USERNAME.trim(),
        passwordHash,
        status: MembershipStatus.VERIFIED,
        profile: { create: { displayName: INITIAL_ADMIN_NAME.trim(), interests: [] } },
      },
      update: {
        passwordHash,
        status: MembershipStatus.VERIFIED,
        profile: { upsert: { create: { displayName: INITIAL_ADMIN_NAME.trim(), interests: [] }, update: { displayName: INITIAL_ADMIN_NAME.trim() } } },
      },
      select: { id: true },
    });
    await prisma.userRole.upsert({
      where: { userId_role: { userId: user.id, role: RoleName.SUPER_ADMIN } },
      create: { userId: user.id, role: RoleName.SUPER_ADMIN },
      update: {},
    });
    console.log(`Initial super-admin is ready for ${email}. Remove INITIAL_ADMIN_PASSWORD from the environment now.`);
  } finally {
    await prisma.$disconnect();
  }
}

seedInitialAdmin().catch((error: unknown) => {
  console.error('Unable to seed initial administrator:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
