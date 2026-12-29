import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { ensureGenerationQueuePolicy } from "./queuePolicy.js";

test("invalid shared limits fail before contacting Redis", async () => {
  let writes = 0;
  const redis = { defineCommand: () => undefined, runCommand: async () => { writes += 1; return 1; } };
  for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(ensureGenerationQueuePolicy(redis, "unused", {
      globalConcurrency: value, limiter: { max: 60, duration: 60_000 }
    }), /positive safe integers/);
  }
  assert.equal(writes, 0);
});

test("real Redis installs one atomic budget and rejects conflicting replicas", { skip: !process.env.AIFILM_TEST_REDIS_URL }, async t => {
  const url = new URL(process.env.AIFILM_TEST_REDIS_URL!);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.ok(Number(url.pathname.slice(1)) >= 10, "Use an isolated Redis database");
  process.env.AIFILM_LOAD_ENV_FILES = "false";
  const { Queue } = await import("bullmq");
  const { redisConnectionOptions } = await import("./runtimePolicy.js");
  const queue = new Queue(`policy-${randomUUID()}`, { connection: redisConnectionOptions(url.toString()) });
  const client = await queue.backend.client;
  const initial = { globalConcurrency: 2, limiter: { max: 10, duration: 60_000 } };
  const other = { globalConcurrency: 4, limiter: { max: 20, duration: 30_000 } };
  try {
    await t.test("simultaneous identical replicas keep one complete shared budget", async () => {
      await Promise.all(Array.from({ length: 12 }, () => ensureGenerationQueuePolicy(client, queue.keys.meta, initial)));
      assert.equal(await queue.getGlobalConcurrency(), initial.globalConcurrency);
      assert.deepEqual(await client.hmget(queue.keys.meta, "max", "duration"), ["10", "60000"]);
    });
    await t.test("any conflicting field rejects without changing other limits", async () => {
      for (const policy of [
        other,
        { ...initial, limiter: { ...initial.limiter, max: 11 } },
        { ...initial, limiter: { ...initial.limiter, duration: 10_000 } }
      ]) {
        await assert.rejects(ensureGenerationQueuePolicy(client, queue.keys.meta, policy), /conflicts with Redis/);
        assert.deepEqual(await client.hmget(queue.keys.meta, "concurrency", "max", "duration"), ["2", "10", "60000"]);
      }
    });
    await t.test("competing first starts cannot produce a mixed policy", async () => {
      await client.hdel(queue.keys.meta, "concurrency", "max", "duration");
      const results = await Promise.allSettled([
        ensureGenerationQueuePolicy(client, queue.keys.meta, initial),
        ensureGenerationQueuePolicy(client, queue.keys.meta, other)
      ]);
      assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
      assert.equal(results.filter(result => result.status === "rejected").length, 1);
      const winner = results[0].status === "fulfilled" ? initial : other;
      assert.deepEqual(await client.hmget(queue.keys.meta, "concurrency", "max", "duration"), [
        String(winner.globalConcurrency), String(winner.limiter.max), String(winner.limiter.duration)
      ]);
    });
    await t.test("legacy partial limits are preserved on conflict and completed on a match", async () => {
      await client.hdel(queue.keys.meta, "concurrency", "max", "duration");
      await queue.setGlobalConcurrency(2);
      await assert.rejects(ensureGenerationQueuePolicy(client, queue.keys.meta, other), /conflicts with Redis/);
      assert.deepEqual(await client.hmget(queue.keys.meta, "concurrency", "max", "duration"), ["2", null, null]);
      await ensureGenerationQueuePolicy(client, queue.keys.meta, initial);
      assert.deepEqual(await client.hmget(queue.keys.meta, "concurrency", "max", "duration"), ["2", "10", "60000"]);
    });
  } finally {
    await client.del(queue.keys.meta);
    await queue.close();
  }
});
