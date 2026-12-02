import { runRedisScript, type ScriptRedis } from "./redisScript.js";
type SharedPolicy = {
  globalConcurrency: number;
  limiter: { max: number; duration: number };
};

// BullMQ 5 stores these three queue-wide limits in queue.keys.meta. Check all
// fields before writing any of them, so a replica with different configuration
// cannot loosen a running queue's budget or leave a partially applied policy.
// Keep this integration covered against the installed BullMQ version.
const installPolicyScript = `
local fields = {'concurrency', 'max', 'duration'}
for i, field in ipairs(fields) do
  local current = redis.call('HGET', KEYS[1], field)
  if current and tonumber(current) ~= tonumber(ARGV[i]) then
    return 0
  end
end
redis.call('HSET', KEYS[1],
  'concurrency', ARGV[1], 'max', ARGV[2], 'duration', ARGV[3])
return 1`;

/** Install once, or join replicas using the same shared budget. Changing an
 * existing budget is an explicit operational action after pausing/draining
 * workers, not a side effect of starting another worker. */
export async function ensureGenerationQueuePolicy(redis: ScriptRedis, metaKey: string, policy: SharedPolicy) {
  const values = [policy.globalConcurrency, policy.limiter.max, policy.limiter.duration];
  if (values.some(value => !Number.isSafeInteger(value) || value < 1)) {
    throw new Error("Generation queue limits must be positive safe integers");
  }
  const installed = await runRedisScript(redis, "manjiaoGenerationPolicyV1", installPolicyScript, [metaKey], values);
  if (Number(installed) !== 1) {
    throw new Error("Generation queue policy conflicts with Redis. Align replica settings; change shared limits only after pausing and draining workers.");
  }
}
