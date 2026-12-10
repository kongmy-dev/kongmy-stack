/**
 * Environment configuration per ADR-0005.
 * Zod-validated, fail-fast on boot with full list of missing/invalid vars.
 * Generated .env.example never hand-maintained.
 */

import { z } from 'zod';
import { writeJsonLine } from './lib/log.ts';

const envSchema = z.object({
  // Core
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),

  // Database
  DATABASE_URL: z
    .string()
    .default('file::memory:')
    .describe('PGlite file path, postgres://, or omit for in-memory'),

  // Authentication (ADR-0008)
  BETTER_AUTH_SECRET: z
    .string()
    .default('dev-secret-key')
    .describe('Session token secret for Bun.password operations'),

  // Tracing / Observability (OTel per ADR-0010)
  OTEL_EXPORTER_OTLP_ENDPOINT: z
    .string()
    .optional()
    .describe('OTLP collector endpoint; console default'),
  OTEL_TRACE_ENABLED: z.enum(['true', 'false']).default('false'),

  // Optional: Sentry or other error reporting (ADR-0005)
  SENTRY_DSN: z.string().optional()
});

export type Environment = z.infer<typeof envSchema>;

let cachedEnv: Environment | null = null;

/**
 * Load and validate env, cache for reuse.
 * Fail-fast: throws with full validation error on first call if config is invalid.
 */
export function loadEnv(): Environment {
  if (cachedEnv) return cachedEnv;

  const raw = {
    NODE_ENV: process.env.NODE_ENV,
    PORT: process.env.PORT,
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    OTEL_EXPORTER_OTLP_ENDPOINT: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
    OTEL_TRACE_ENABLED: process.env.OTEL_TRACE_ENABLED,
    SENTRY_DSN: process.env.SENTRY_DSN
  };

  try {
    cachedEnv = envSchema.parse(raw);
  } catch (err) {
    if (err instanceof z.ZodError) {
      writeJsonLine('stderr', {
        level: 'error',
        message: 'environment_validation_failed',
        issues: err.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      });
    }
    throw err;
  }

  return cachedEnv;
}

// Export singleton for main.ts
export const env = loadEnv();

/**
 * Generate .env.example from schema.
 * Used by scripts/generate-env-example.ts in CI.
 */
export function generateEnvExample(): string {
  const lines: string[] = [];

  for (const [key, schema] of Object.entries(envSchema.shape)) {
    // `_def` is zod internals, so there is no published type to import. Naming the two
    // fields this generator actually reads keeps the reach documented and narrow — an
    // `any` here would also silently swallow a shape change in a future zod.
    const zodSchema = schema as z.ZodType & {
      description?: string;
      _def?: { description?: string; defaultValue?: unknown };
    };
    const description = zodSchema.description || zodSchema._def?.description;

    // Extract default value from zod schema
    let defaultValue: unknown;
    const rawDefault = zodSchema._def?.defaultValue;
    if (rawDefault !== undefined) {
      // In zod v4+, default values are functions that need to be called
      if (typeof rawDefault === 'function') {
        try {
          defaultValue = (rawDefault as () => unknown)();
        } catch {
          // If calling throws, treat it as having no printable default
          defaultValue = undefined;
        }
      } else {
        defaultValue = rawDefault;
      }
    }

    if (description) {
      lines.push(`# ${description}`);
    }

    if (defaultValue !== undefined) {
      lines.push(`${key}=${defaultValue}`);
    } else {
      lines.push(`${key}=`);
    }

    lines.push('');
  }

  return lines.join('\n');
}
