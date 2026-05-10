import bcrypt from "bcryptjs";
import { CarType } from "../generated/client/index.js";
import { prisma } from "../src/client.js";

async function main() {
  const market = await prisma.market.upsert({
    where: { id: 1 },
    update: { name: "Test Car Market" },
    create: { id: 1, name: "Test Car Market" },
  });

  // Rates in tiyin (1/100 UZS). Sedan = 5_000 UZS/hr, Truck = 10_000, SUV = 7_000.
  const groupSpecs = [
    { name: "Sedan", hourlyRate: 500_000n, carType: CarType.SEDAN, prefix: "A" },
    { name: "Truck", hourlyRate: 1_000_000n, carType: CarType.TRUCK, prefix: "B" },
    { name: "SUV", hourlyRate: 700_000n, carType: CarType.SUV, prefix: "C" },
  ] as const;

  for (const spec of groupSpecs) {
    const group = await prisma.group.upsert({
      where: { marketId_name: { marketId: market.id, name: spec.name } },
      update: { hourlyRate: spec.hourlyRate, carType: spec.carType },
      create: {
        marketId: market.id,
        name: spec.name,
        hourlyRate: spec.hourlyRate,
        carType: spec.carType,
      },
    });
    for (let i = 1; i <= 10; i++) {
      const number = `${spec.prefix}-${i}`;
      await prisma.cell.upsert({
        where: { groupId_number: { groupId: group.id, number } },
        update: {},
        create: { groupId: group.id, number },
      });
    }
  }

  const passwordHash = await bcrypt.hash("test1234", 12);
  const clients = [
    {
      phone: "+998901111111",
      fullName: "Test Client 1",
      plate: "01A111AA",
      type: CarType.SEDAN,
    },
    {
      phone: "+998902222222",
      fullName: "Test Client 2",
      plate: "01B222BB",
      type: CarType.SUV,
    },
  ] as const;

  for (const c of clients) {
    const client = await prisma.client.upsert({
      where: { phone: c.phone },
      update: { fullName: c.fullName, passwordHash },
      create: { phone: c.phone, passwordHash, fullName: c.fullName },
    });
    await prisma.car.upsert({
      where: { plateNumber: c.plate },
      update: { type: c.type, clientId: client.id },
      create: { clientId: client.id, plateNumber: c.plate, type: c.type },
    });
  }

  console.log("Seed complete.");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
