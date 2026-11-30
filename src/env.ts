import "server-only";
import { z } from "zod";

// All configuration is validated once at startup. A missing or malformed
// secret fails fast instead of surfacing later as a confusing runtime error.
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  IP_HASH_SECRET: z.string().min(32, "IP_HASH_SECRET must be at least 32 characters"),
  APP_ORIGIN: z.string().url(),
  PAGESPEED_API_KEY: z.string().optional().default(""),
  SCAN_MAX_PAGES: z.coerce.number().int().min(1).max(500).default(15),
  SCANS_PER_MINUTE_PER_IP: z.coerce.number().int().min(1).max(100).default(5),
  ALLOW_PRIVATE_TARGETS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Invalid environment configuration:\n${issues}`);
}

export const env = {
  ...parsed.data,
  // Never allow private targets in production, regardless of the variable.
  ALLOW_PRIVATE_TARGETS: parsed.data.NODE_ENV !== "production" && parsed.data.ALLOW_PRIVATE_TARGETS,
};
