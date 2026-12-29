import { PrismaClient } from "@prisma/client";
import { getServerEnv, isDatabaseConfigured } from "@/lib/env";

const globalForPrisma = globalThis as unknown as {
  __careDarwazaPrisma?: PrismaClient;
};

export function getPrismaClient(): PrismaClient | null {
  const env = getServerEnv();
  if (!isDatabaseConfigured(env)) return null;

  if (!globalForPrisma.__careDarwazaPrisma) {
    globalForPrisma.__careDarwazaPrisma = new PrismaClient({
      log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
  }
  return globalForPrisma.__careDarwazaPrisma;
}

export async function pingDatabase(timeoutMs = 1500): Promise<{
  ok: boolean;
  latencyMs: number;
  reason?: string;
}> {
  const client = getPrismaClient();
  if (!client) {
    return { ok: false, latencyMs: 0, reason: "DATABASE_UNCONFIGURED" };
  }
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      client.$queryRaw`SELECT 1`,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("DB_PING_TIMEOUT")), timeoutMs);
      }),
    ]);
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      reason: err instanceof Error ? err.message : "DB_PING_FAILED",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function canUseDemoFallback(): boolean {
  const env = getServerEnv();
  return env.ALLOW_DEMO_DATASET;
}
