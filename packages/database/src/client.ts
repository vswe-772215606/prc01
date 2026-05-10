import { PrismaClient } from "../generated/client/index.js";

declare global {
  // eslint-disable-next-line no-var
  var __carMarketPrisma: PrismaClient | undefined;
}

export const prisma: PrismaClient =
  globalThis.__carMarketPrisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "warn", "error"]
        : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__carMarketPrisma = prisma;
}
