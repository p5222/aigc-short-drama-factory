import assert from "node:assert/strict";
import test from "node:test";
import { generationRuntimePolicy, generationWorkerMode, redisConnectionOptions } from "./runtimePolicy.js";
import { dispatchPage } from "./boundedDispatch.js";

test("worker replicas have an explicit shared concurrency cap and rate budget", () => {
  const policy = generationRuntimePolicy({ GENERATION_CONCURRENCY: "8", GENERATION_GLOBAL_CONCURRENCY: "3" });
  assert.equal(policy.concurrency, 8);
  assert.equal(policy.globalConcurrency, 3);
  assert.deepEqual(policy.limiter, { max: 60, duration: 60_000 });
  assert.equal(generationRuntimePolicy({ GENERATION_CONCURRENCY: "8" }).globalConcurrency, 1);
  for (const value of ["0", "-2", "1.5", "NaN", "Infinity", "65"]) {
    assert.throws(() => generationRuntimePolicy({ GENERATION_CONCURRENCY: value }), /GENERATION_CONCURRENCY/);
  }
  assert.throws(() => generationRuntimePolicy({ GENERATION_JOB_ATTEMPTS: "11" }), /GENERATION_JOB_ATTEMPTS/);
});

test("Redis TLS, encoded credentials, database and IPv6 survive configuration parsing", () => {
  const options = redisConnectionOptions("rediss://user%40team:p%3Ass%25@cache.example:6380/12");
  assert.deepEqual(options, {
    host: "cache.example", port: 6380, username: "user@team", password: "p:ss%", db: 12,
    tls: {}, maxRetriesPerRequest: null
  });
  assert.equal(redisConnectionOptions("redis://[::1]:6379/0").host, "::1");
  for (const url of ["https://cache.example", "redis://cache.example/-1", "redis://cache.example/1.5", "redis://%xx:secret@cache.example"]) {
    assert.throws(() => redisConnectionOptions(url));
  }
  assert.throws(() => redisConnectionOptions("invalid-secret-value"), error => {
    assert.ok(error instanceof Error && !error.message.includes("secret"));
    return true;
  });
});

test("dispatch respects its in-flight cap and drains a page after one task fails", async () => {
  let active = 0, peak = 0;
  const delivered: number[] = [];
  await assert.rejects(dispatchPage(Array.from({ length: 25 }, (_, i) => i), 4, async item => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise<void>(resolve => setImmediate(resolve));
    active -= 1;
    delivered.push(item);
    if (item === 3) throw new Error("Redis unavailable for one task");
  }), AggregateError);
  assert.equal(peak, 4);
  assert.deepEqual(delivered.sort((a, b) => a - b), Array.from({ length: 25 }, (_, i) => i));
  assert.equal(active, 0);
});

test("empty dispatch does no work and invalid capacity fails before delivery", async () => {
  let calls = 0;
  await dispatchPage([], 4, async () => { calls += 1; });
  await assert.rejects(dispatchPage([1], 0, async () => { calls += 1; }), /concurrency/);
  assert.equal(calls, 0);
});

test("worker separation is opt-in and rejects ambiguous deployment modes", () => {
  assert.equal(generationWorkerMode({}), "embedded");
  assert.equal(generationWorkerMode({ GENERATION_WORKER_MODE: "external" }), "external");
  assert.throws(() => generationWorkerMode({ GENERATION_WORKER_MODE: "false" }), /GENERATION_WORKER_MODE/);
});
