import { RoleType } from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { hashPassword } from '../src/lib/auth';

async function main() {
  const [, , emailArg, passwordArg, nameArg, roleArg] = process.argv;

  if (!emailArg || !passwordArg) {
    console.error(
      'Usage: npx tsx scripts/create-user.ts <email> <password> [name] [ADMIN|MANAGER|READ_ONLY]'
    );
    process.exit(1);
  }

  const email = emailArg.toLowerCase();
  const name = nameArg || email.split('@')[0];
  const roleType = (roleArg as RoleType) || RoleType.ADMIN;

  if (!Object.values(RoleType).includes(roleType)) {
    console.error('Role must be ADMIN, MANAGER, or READ_ONLY');
    process.exit(1);
  }

  const role = await prisma.role.upsert({
    where: { type: roleType },
    update: {},
    create: {
      type: roleType,
      name:
        roleType === RoleType.ADMIN
          ? 'Administrator'
          : roleType === RoleType.MANAGER
            ? 'Monitoring Manager'
            : 'Read-Only',
    },
  });

  const passwordHash = await hashPassword(passwordArg);

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      name,
      passwordHash,
      roleId: role.id,
      isActive: true,
    },
    create: {
      email,
      name,
      passwordHash,
      roleId: role.id,
      isActive: true,
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: { select: { type: true } },
    },
  });

  console.log('User account ready:');
  console.log(`  Email:    ${user.email}`);
  console.log(`  Password: ${passwordArg}`);
  console.log(`  Name:     ${user.name}`);
  console.log(`  Role:     ${user.role.type}`);
}

main()
  .catch((err) => {
    console.error('Failed to create user:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
