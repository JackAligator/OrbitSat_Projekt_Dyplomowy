// prisma/seed.js
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  // 1) Uczestnik — idempotentnie po anonTag (UNIQUE)
  const participant = await prisma.participant.upsert({
    where: { anonTag: "TEST-001" },
    update: { age: 24 },            // jeśli już istnieje, tylko uaktualnij wiek
    create: { anonTag: "TEST-001", age: 24 },
  });

  // 2) Nowa sesja dla tego uczestnika (za każdym seedem świeża)
  const session = await prisma.session.create({
    data: {
      participantId: participant.id,
      protocol: "MCT_v1",
      consentGiven: true,
    },
    select: { id: true },
  });

  // 3) Wyczyść próby tej sesji (na wszelki wypadek) i wstaw kilka rekordów
  await prisma.trial.deleteMany({ where: { sessionId: session.id } });

  await prisma.trial.createMany({
    data: [
      {
        sessionId: session.id,
        trialIndex: 0,
        blockNumber: 1,
        isDeviant: false,
        responded: false,
        reactionMs: null,
        correct: null,
        responseCount: 0,
        timestamp: new Date(),
      },
      {
        sessionId: session.id,
        trialIndex: 1,
        blockNumber: 1,
        isDeviant: true,
        responded: true,
        reactionMs: 520,
        correct: true,
        responseCount: 1,
        timestamp: new Date(),
      },
      {
        sessionId: session.id,
        trialIndex: 2,
        blockNumber: 1,
        isDeviant: false,
        responded: false,
        reactionMs: null,
        correct: null,
        responseCount: 0,
        timestamp: new Date(),
      },
    ],
  });

  // 4) MindWandering — idempotentnie per sesja
  await prisma.mindWandering.upsert({
    where: { sessionId: session.id },
    update: {
      answers: { mw1: 3, mw2: 4, mw3: 2, mw4: 5, mw5: 4 },
      rawScore: 18,
      norm0to100: 60.0,
    },
    create: {
      sessionId: session.id,
      answers: { mw1: 3, mw2: 4, mw3: 2, mw4: 5, mw5: 4 },
      rawScore: 18,
      norm0to100: 60.0,
    },
  });

  console.log("Seed OK → sessionId:", session.id);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
