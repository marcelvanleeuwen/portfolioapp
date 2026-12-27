import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Orbit's database URL ends in sslmode=require. The pg driver reads that as "also verify the
 * certificate", which fails on a self-signed one. This restores the standard PostgreSQL meaning:
 * encrypted, without certificate verification. Use sslmode=verify-full to verify.
 */
function withStandardSslMode(connectionString: string) {
  if (!/[?&]sslmode=require(&|$)/.test(connectionString)) return connectionString;
  if (connectionString.includes("uselibpqcompat=")) return connectionString;
  return `${connectionString}&uselibpqcompat=true`;
}

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  // `next build` loads this file but never queries, so the build works without a database.
  const building = process.env.NEXT_PHASE === "phase-production-build";
  if (!connectionString && !building) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: connectionString && withStandardSslMode(connectionString) }) });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
