import { z } from "zod";

/** Treats an empty string in .env the same as a missing value. */
const optionalText = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    DATABASE_URL: optionalText,
    REDIS_URL: optionalText,
    DATA_DIR: z.string().default(".data/pglite"),
    JWT_SECRET: optionalText,
    ADMIN_EMAIL: optionalText,
    ADMIN_PASSWORD: optionalText,
    TRUST_PROXY: z.stringbool().default(false),
    /** One server with 512 MB held 30,000 fans and ran out of memory at 40,000. */
    MAX_SOCKETS: z.coerce.number().int().min(1).default(25_000),
    /** The matches run for ever and the disk does not grow. A week of all four matches takes about 215 MB. */
    KEEP_DAYS: z.coerce.number().min(0.01).default(7),
    BALL_INTERVAL_MS: z.coerce.number().int().min(200).max(3000).default(2200),
    /** Real matches are played again more slowly, because fans know the players and want to read. */
    REPLAY_INTERVAL_MS: z.coerce.number().int().min(200).max(60_000).default(5_000),
    GEMINI_API_KEY: optionalText,
    GEMINI_MODEL: optionalText,
    GROQ_API_KEY: optionalText,
    GROQ_MODEL: optionalText,
    AI_PER_MINUTE: z.coerce.number().int().min(1).default(12),
    AI_DAILY_BUDGET: z.coerce.number().int().min(0).default(450),
    AI_RESERVED_PER_DAY: z.coerce.number().int().min(0).default(250),
    /** The free plan of Groq allows 10 a minute and 100 a day. */
    GROQ_PER_MINUTE: z.coerce.number().int().min(1).default(8),
    GROQ_DAILY_BUDGET: z.coerce.number().int().min(0).default(90),
    GROQ_RESERVED_PER_DAY: z.coerce.number().int().min(0).default(60),
    /** For scores of real matches. Without it, the app does not offer them. */
    CRICKET_API_KEY: optionalText,
    /** Requests a day that the plan allows. The provider reports its own limit too, and the lower one counts. */
    CRICKET_DAILY_LIMIT: z.coerce.number().int().min(0).default(100),
    /** Reads the open files of Cricsheet for statistics and rankings. On in production unless switched off. */
    STATS_IMPORT: z.stringbool().optional(),
    COMMENTARY_WARMING: z.stringbool().default(false),
    VAPID_PUBLIC_KEY: optionalText,
    VAPID_PRIVATE_KEY: optionalText,
    VAPID_SUBJECT: optionalText,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && (env.JWT_SECRET?.length ?? 0) < 32) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "must be set to at least 32 characters in production (openssl rand -hex 32)",
      });
    }
    if (Boolean(env.ADMIN_EMAIL) !== Boolean(env.ADMIN_PASSWORD)) {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_EMAIL"],
        message: "ADMIN_EMAIL and ADMIN_PASSWORD must be set together",
      });
    }
    if (env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.length < 8) {
      ctx.addIssue({ code: "custom", path: ["ADMIN_PASSWORD"], message: "must be at least 8 characters" });
    }
  })
  .transform((env) => ({
    ...env,
    STATS_IMPORT: env.STATS_IMPORT ?? env.NODE_ENV === "production",
    JWT_SECRET: env.JWT_SECRET ?? "development-only-secret-not-for-production",
  }));

export type Env = z.output<typeof envSchema>;

/** Reads and validates the environment. Throws one readable error that lists every problem. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment:\n${problems.join("\n")}`);
}
