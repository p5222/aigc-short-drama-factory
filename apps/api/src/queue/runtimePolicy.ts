type Environment = Record<string, string | undefined>;

export function integerSetting(env: Environment, key: string, fallback: number, maximum: number) {
  const raw = env[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${key} must be an integer between 1 and ${maximum}`);
  }
  return value;
}

/** Bound each process and the whole queue separately. Replicas must use the same
 * global settings; adding replicas must not silently multiply provider traffic. */
export function generationRuntimePolicy(env: Environment = process.env) {
  const concurrency = integerSetting(env, "GENERATION_CONCURRENCY", 1, 64);
  return {
    concurrency,
    globalConcurrency: integerSetting(env, "GENERATION_GLOBAL_CONCURRENCY", 1, 256),
    limiter: {
      max: integerSetting(env, "GENERATION_RATE_LIMIT_MAX", 60, 10_000),
      duration: integerSetting(env, "GENERATION_RATE_LIMIT_DURATION_MS", 60_000, 3_600_000)
    },
    attempts: integerSetting(env, "GENERATION_JOB_ATTEMPTS", 3, 10),
    backoffMs: integerSetting(env, "GENERATION_JOB_BACKOFF_MS", 5000, 300_000),
    dispatchConcurrency: integerSetting(env, "GENERATION_DISPATCH_CONCURRENCY", 8, 32)
  };
}

export function generationWorkerMode(env: Environment = process.env) {
  const mode = env.GENERATION_WORKER_MODE ?? "embedded";
  if (mode !== "embedded" && mode !== "external") throw new Error("GENERATION_WORKER_MODE must be embedded or external");
  return mode;
}

export function redisConnectionOptions(redisUrl = "redis://localhost:6379") {
  let url: URL;
  try { url = new URL(redisUrl); } catch { throw new Error("REDIS_URL is invalid"); }
  if (!["redis:", "rediss:"].includes(url.protocol)) throw new Error("REDIS_URL must use redis:// or rediss://");
  const database = url.pathname.replace(/^\//, "");
  if (database && !/^\d+$/.test(database)) throw new Error("REDIS_URL database must be a non-negative integer");
  const db = database ? Number(database) : 0;
  if (!Number.isSafeInteger(db)) throw new Error("REDIS_URL database is out of range");
  let username: string | undefined;
  let password: string | undefined;
  try {
    username = url.username ? decodeURIComponent(url.username) : undefined;
    password = url.password ? decodeURIComponent(url.password) : undefined;
  } catch { throw new Error("REDIS_URL credentials have invalid encoding"); }
  return {
    host: url.hostname.replace(/^\[|\]$/g, "") || "localhost",
    port: Number(url.port || 6379),
    username, password, db,
    ...(url.protocol === "rediss:" ? { tls: {} } : {}),
    maxRetriesPerRequest: null
  };
}
