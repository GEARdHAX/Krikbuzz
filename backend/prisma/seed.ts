import bcrypt from "bcryptjs";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/db.js";

async function seedAdmin(): Promise<void> {
  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 10);

  await prisma.user.upsert({
    where: { email: env.ADMIN_EMAIL.toLowerCase() },
    update: {
      name: env.ADMIN_NAME,
      role: "ADMIN",
    },
    create: {
      email: env.ADMIN_EMAIL.toLowerCase(),
      passwordHash,
      name: env.ADMIN_NAME,
      role: "ADMIN",
    },
  });

  console.log(`Seeded admin account: ${env.ADMIN_EMAIL.toLowerCase()}`);
}

async function seedDemoMatch(): Promise<void> {
  await prisma.match.upsert({
    where: { id: "demo" },
    update: {},
    create: {
      id: "demo",
      title: "India vs Australia — Live T20 Demo",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 20,
      status: "LIVE",
      currentInnings: 1,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      lastSeq: 0,
    },
  });

  console.log("Seeded demo match: demo");
}

async function main(): Promise<void> {
  await seedAdmin();
  await seedDemoMatch();
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
