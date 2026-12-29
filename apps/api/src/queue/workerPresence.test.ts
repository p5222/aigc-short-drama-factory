import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { externalGenerationWorkerReady, startWorkerPresence, workerPresenceKey } from "./workerPresence.js";
import { runRedisScript } from "./redisScript.js";

test("external readiness is revision-specific and fails closed on Redis errors", async () => {
  assert.notEqual(workerPresenceKey("release-a"), workerPresenceKey("release-b"));
  assert.equal(workerPresenceKey("release-a"), workerPresenceKey("release-a"));
  assert.equal(await externalGenerationWorkerReady({
    defineCommand: () => undefined,
    runCommand: async () => { throw new Error("Redis disconnected"); }
  }), false);
});

test("external readiness has a deadline even when the Redis client never connects", async () => {
  // Keep this isolated test alive while the production timeout remains unref'ed.
  const hold = setInterval(() => undefined, 1000);
  try {
    assert.equal(await externalGenerationWorkerReady(new Promise<never>(() => undefined), "unreachable", 10), false);
  } finally { clearInterval(hold); }
});

test("real Redis worker presence tolerates replicas and excludes old revisions and stale members", { skip: !process.env.AIFILM_TEST_REDIS_URL }, async () => {
  const url = new URL(process.env.AIFILM_TEST_REDIS_URL!);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.ok(Number(url.pathname.slice(1)) >= 10);
  process.env.AIFILM_LOAD_ENV_FILES = "false";
  process.env.REDIS_URL = url.toString();
  const queue = await import("./generationQueue.js");
  const client = await queue.generationQueue.backend.client;
  const key = workerPresenceKey(`test-${crypto.randomUUID()}`);
  const otherKey = workerPresenceKey(`old-${crypto.randomUUID()}`);
  const cleanups: (() => Promise<void>)[] = [];
  try {
    assert.equal(await externalGenerationWorkerReady(client, key), false);
    const stopFirst = await startWorkerPresence(client, () => true, key);
    const stopSecond = await startWorkerPresence(client, () => true, key);
    cleanups.push(stopFirst, stopSecond);
    assert.equal(await externalGenerationWorkerReady(client, key), true);
    assert.equal(await externalGenerationWorkerReady(client, otherKey), false);
    await stopFirst();
    assert.equal(await externalGenerationWorkerReady(client, key), true);
    await stopSecond();
    assert.equal(await externalGenerationWorkerReady(client, key), false);
    await runRedisScript(client, "manjiaoWorkerTestExpired", "return redis.call('ZADD', KEYS[1], 1, ARGV[1])", [key], ["expired-worker"]);
    assert.equal(await externalGenerationWorkerReady(client, key), false);
  } finally {
    await Promise.allSettled(cleanups.map(cleanup => cleanup()));
    await client.del(key, otherKey);
    await queue.generationQueue.close();
    await queue.generationQueueEvents.close();
  }
});
