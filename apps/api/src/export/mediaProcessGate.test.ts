import assert from "node:assert/strict";
import test from "node:test";
import { MediaProcessCapacityError, MediaProcessGate, mediaProcessPolicy } from "./mediaProcessGate.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

test("media admission preserves FIFO order, bounds memory, and releases after rejection", async () => {
  const gate = new MediaProcessGate({ concurrency: 1, maxQueued: 2, waitTimeoutMs: 10_000 });
  const hold = deferred();
  const started: string[] = [];
  const first = gate.run(async () => { started.push("first"); await hold.promise; });
  const second = gate.run(async () => { started.push("second"); throw new Error("encoder failed"); });
  const secondFailure = assert.rejects(second, /encoder failed/);
  const third = gate.run(async () => { started.push("third"); return 3; });
  await assert.rejects(gate.run(async () => { started.push("overflow"); }), error => (
    error instanceof MediaProcessCapacityError && error.code === "queue_full"
  ));
  assert.deepEqual(gate.snapshot, { active: 1, queued: 2 });
  hold.resolve();
  await first;
  await secondFailure;
  assert.equal(await third, 3);
  assert.deepEqual(started, ["first", "second", "third"]);
  assert.deepEqual(gate.snapshot, { active: 0, queued: 0 });
});

test("waiting deadline never starts an expired operation or consumes the active slot", async context => {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const gate = new MediaProcessGate({ concurrency: 1, maxQueued: 1, waitTimeoutMs: 100 });
  const hold = deferred();
  const first = gate.run(() => hold.promise);
  let expiredStarted = false;
  const expired = gate.run(async () => { expiredStarted = true; });
  const failure = assert.rejects(expired, error => (
    error instanceof MediaProcessCapacityError && error.code === "queue_timeout"
  ));
  context.mock.timers.tick(100);
  await failure;
  assert.deepEqual(gate.snapshot, { active: 1, queued: 0 });
  const next = gate.run(async () => "next");
  hold.resolve();
  await first;
  assert.equal(await next, "next");
  assert.equal(expiredStarted, false);
  assert.deepEqual(gate.snapshot, { active: 0, queued: 0 });
});

test("an event-loop stall cannot admit overdue work before its timer fires", async context => {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const gate = new MediaProcessGate({ concurrency: 1, maxQueued: 1, waitTimeoutMs: 100 });
  const hold = deferred();
  const first = gate.run(() => hold.promise);
  let starts = 0;
  const waiting = gate.run(async () => { starts += 1; });
  const failure = assert.rejects(waiting, MediaProcessCapacityError);
  context.mock.timers.setTime(101);
  hold.resolve();
  await first;
  await failure;
  assert.equal(starts, 0);
  assert.deepEqual(gate.snapshot, { active: 0, queued: 0 });
});

test("concurrent process cap holds across a burst and thrown operations", async () => {
  const gate = new MediaProcessGate({ concurrency: 3, maxQueued: 24, waitTimeoutMs: 10_000 });
  let active = 0, peak = 0;
  const results = await Promise.allSettled(Array.from({ length: 24 }, (_, i) => gate.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise<void>(resolve => setImmediate(resolve));
    active -= 1;
    if (i === 2) throw new Error("spawn failed");
    return i;
  })));
  assert.equal(peak, 3);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 23);
  assert.deepEqual(gate.snapshot, { active: 0, queued: 0 });
  assert.equal(await gate.run(async () => "recovered"), "recovered");
});

test("media runtime policy rejects unbounded or malformed values", () => {
  assert.deepEqual(mediaProcessPolicy({}), { concurrency: 1, maxQueued: 16, waitTimeoutMs: 120_000 });
  for (const value of ["0", "-1", "1.2", "NaN", "Infinity", "17"]) {
    assert.throws(() => mediaProcessPolicy({ MEDIA_PROCESS_CONCURRENCY: value }), /MEDIA_PROCESS_CONCURRENCY/);
  }
  assert.throws(() => mediaProcessPolicy({ MEDIA_PROCESS_MAX_QUEUED: "129" }));
  assert.throws(() => mediaProcessPolicy({ MEDIA_PROCESS_WAIT_TIMEOUT_MS: "900001" }));
});
