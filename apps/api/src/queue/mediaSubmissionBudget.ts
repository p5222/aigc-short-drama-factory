import { setTimeout as delay } from "node:timers/promises";
import { runRedisScript, type ScriptRedis } from "./redisScript.js";
import { integerSetting } from "./runtimePolicy.js";

// One queue-wide admission counter per window, measured with Redis time.
const admissionScript = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local window = math.floor(now / tonumber(ARGV[2]))
local current = tonumber(redis.call('HGET', KEYS[1], 'window') or '-1')
if current ~= window then redis.call('HSET', KEYS[1], 'window', window, 'count', 0) end
local count = tonumber(redis.call('HGET', KEYS[1], 'count') or '0')
if count >= tonumber(ARGV[1]) then return tonumber(ARGV[2]) - (now % tonumber(ARGV[2])) end
redis.call('HINCRBY', KEYS[1], 'count', 1)
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[2]) * 2)
return 0`;
export function mediaSubmissionPolicy(env: Record<string, string | undefined> = process.env) {
  return { globalConcurrency: 1, limiter: {
    max: integerSetting(env, "MEDIA_SUBMISSION_RATE_MAX", 20, 10_000),
    duration: integerSetting(env, "MEDIA_SUBMISSION_RATE_DURATION_MS", 60_000, 3_600_000)
  } };
}
export async function mediaSubmissionWait(redis: ScriptRedis, key: string, policy = mediaSubmissionPolicy()) {
  return Number(await runRedisScript(redis, "manjiaoMediaAdmissionV1", admissionScript, [key], [policy.limiter.max, policy.limiter.duration]));
}
export async function acquireMediaSubmission() {
  const { mediaQueue } = await import("./mediaQueue.js");
  const redis = await mediaQueue.backend.client;
  for (;;) {
    const wait = await mediaSubmissionWait(redis, `${mediaQueue.keys.meta}:submission-window`);
    if (wait === 0) return;
    await delay(Math.min(wait, 30_000));
  }
}
