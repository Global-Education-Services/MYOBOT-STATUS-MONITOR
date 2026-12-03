import { RoleType } from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { hashPassword } from '../src/lib/auth';

async function main() {
  console.log('[MYOBOT Seed] Ensuring default roles...');

  const roles: Array<{ type: RoleType; name: string; description: string }> = [
    {
      type: RoleType.ADMIN,
      name: 'Administrator',
      description: 'Full administrative access to monitors, users, settings, and security.',
    },
    {
      type: RoleType.MANAGER,
      name: 'Monitoring Manager',
      description: 'Can create and manage monitors, incidents, maintenance, and status pages.',
    },
    {
      type: RoleType.READ_ONLY,
      name: 'Read-Only',
      description: 'Read-only access to dashboards, reports, and incident timelines.',
    },
  ];

  for (const r of roles) {
    await prisma.role.upsert({
      where: { type: r.type },
      update: { name: r.name, description: r.description },
      create: r,
    });
  }

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@myobot.local').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'ChangeMe!2026';
  const adminName = process.env.ADMIN_NAME || 'System Administrator';

  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existing) {
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { type: RoleType.ADMIN } });
    const passwordHash = await hashPassword(adminPassword);
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: adminName,
        passwordHash,
        roleId: adminRole.id,
      },
    });
    console.log(`[MYOBOT Seed] Created initial administrator: ${adminEmail}`);
  } else {
    console.log(`[MYOBOT Seed] Administrator already exists: ${adminEmail}`);
  }
}

main()
  .catch((err) => {
    console.error('[MYOBOT Seed] Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
