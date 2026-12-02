import { createHash, randomUUID } from "node:crypto";
import { runRedisScript, type ScriptRedis } from "./redisScript.js";

// Use Redis time so hosts with different local clocks cannot extend liveness.
const heartbeatScript = `
local now = tonumber(redis.call('TIME')[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 30)
redis.call('ZADD', KEYS[1], now, ARGV[1])
redis.call('EXPIRE', KEYS[1], 60)
return 1`;
const readyScript = `
local now = tonumber(redis.call('TIME')[1])
return redis.call('ZCOUNT', KEYS[1], '(' .. (now - 30), '+inf')`;
const removeScript = `return redis.call('ZREM', KEYS[1], ARGV[1])`;

export function workerPresenceKey(revision = process.env.APP_REVISION || "development") {
  return `manjiao:generation:workers:${createHash("sha256").update(revision).digest("hex").slice(0, 24)}`;
}

export async function externalGenerationWorkerReady(redis: ScriptRedis | Promise<ScriptRedis>, key = workerPresenceKey(), timeoutMs = 3000) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(redis).then(client => runRedisScript(client, "manjiaoWorkerReadyV1", readyScript, [key])).then(value => Number(value) > 0).catch(() => false),
      new Promise<boolean>(resolve => {
        timeout = setTimeout(() => resolve(false), timeoutMs);
        timeout.unref();
      })
    ]);
  } finally { if (timeout) clearTimeout(timeout); }
}

export async function startWorkerPresence(redis: ScriptRedis, ready: () => boolean, key = workerPresenceKey()) {
  const member = randomUUID();
  let stopped = false;
  let pending: Promise<void> | undefined;
  const refresh = () => {
    if (stopped || pending) return pending ?? Promise.resolve();
    pending = (async () => {
      if (ready()) await runRedisScript(redis, "manjiaoWorkerHeartbeatV1", heartbeatScript, [key], [member]);
      else await runRedisScript(redis, "manjiaoWorkerRemoveV1", removeScript, [key], [member]);
    })().finally(() => { pending = undefined; });
    return pending;
  };
  await refresh();
  const timer = setInterval(() => {
    void refresh().catch(() => console.warn("[generation worker] presence unavailable"));
  }, 10_000);
  timer.unref();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await pending?.catch(() => undefined);
    await runRedisScript(redis, "manjiaoWorkerRemoveV1", removeScript, [key], [member]);
  };
}
