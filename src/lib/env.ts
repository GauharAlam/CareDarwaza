import { z } from "zod";

const optionalUrlSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().url().optional(),
);

const optionalNonEmptySchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);

const booleanEnvSchema = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0" || normalized === "") {
      return false;
    }
  }
  return value;
}, z.boolean().default(false));

export const serverEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    DATABASE_URL: optionalUrlSchema,
    DIRECT_URL: optionalUrlSchema,
    UPSTASH_REDIS_REST_URL: optionalUrlSchema,
    UPSTASH_REDIS_REST_TOKEN: optionalNonEmptySchema,
    REDIS_TIMEOUT_MS: z.coerce.number().int().min(100).max(5000).default(800),
    GOV_BLOOD_API_URL: optionalUrlSchema,
    GOV_BLOOD_API_KEY: optionalNonEmptySchema,
    ERAKTKOSH_API_KEY: optionalNonEmptySchema,
    NMC_API_URL: optionalUrlSchema,
    NMC_API_KEY: optionalNonEmptySchema,
    ABDM_CLIENT_ID: optionalNonEmptySchema,
    ABDM_CLIENT_SECRET: optionalNonEmptySchema,
    ABDM_HPR_API_URL: optionalUrlSchema,
    ABDM_HPR_CLIENT_ID: optionalNonEmptySchema,
    ABDM_HPR_CLIENT_SECRET: optionalNonEmptySchema,
    CRON_SECRET: optionalNonEmptySchema,
    HEALTH_CHECK_TOKEN: optionalNonEmptySchema,
    NEXT_PUBLIC_SITE_URL: optionalUrlSchema,
    GOV_API_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(200)
      .max(10000)
      .default(1500),
    ALLOW_DEMO_DATASET: booleanEnvSchema,
  })
  .superRefine((env, ctx) => {
    const hasRedisUrl = Boolean(env.UPSTASH_REDIS_REST_URL);
    const hasRedisToken = Boolean(env.UPSTASH_REDIS_REST_TOKEN);
    if (hasRedisUrl !== hasRedisToken) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasRedisUrl ? "UPSTASH_REDIS_REST_TOKEN" : "UPSTASH_REDIS_REST_URL"],
        message:
          "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be configured together.",
      });
    }

    if (
      env.NODE_ENV === "production" &&
      !env.DATABASE_URL &&
      !env.ALLOW_DEMO_DATASET
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message:
          "DATABASE_URL is required in production unless ALLOW_DEMO_DATASET=true is explicitly set.",
      });
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

function formatSafeEnvIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
}

export function parseServerEnv(
  raw: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(
      `Invalid CareDarwaza environment configuration: ${formatSafeEnvIssues(result.error)}`,
    );
  }
  return result.data;
}

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  cachedEnv = parseServerEnv(process.env);
  return cachedEnv;
}

export function resetServerEnvCache(): void {
  cachedEnv = null;
}

export function isRedisConfigured(env: ServerEnv = getServerEnv()): boolean {
  return Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
}

export function isDatabaseConfigured(env: ServerEnv = getServerEnv()): boolean {
  return Boolean(env.DATABASE_URL);
}
