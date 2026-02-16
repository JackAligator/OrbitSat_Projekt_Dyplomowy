import { prisma } from "../src/lib/prisma";

async function main() {
  const p = await prisma.participant.create({
    data: { anonTag: "test-user" },
  });
  console.log("OK, inserted participant:", p.id);
}
main().finally(() => prisma.$disconnect());
