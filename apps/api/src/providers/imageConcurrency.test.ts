import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

test("two durable image jobs in one worker can occupy both shared concurrency lanes", { timeout: 10_000 }, async () => {
  process.env.AIFILM_LOAD_ENV_FILES = "false";
  const { generateImage } = await import("./dashscopeImage.js");
  const { mediaExecution } = await import("../queue/mediaExecution.js");
  const { withImageSubmissionGuard } = await import("./imageSubmission.js");
  let release!: () => void, overlap!: () => void;
  const responses = new Promise<void>(resolve => { release = resolve; });
  const bothArrived = new Promise<void>(resolve => { overlap = resolve; });
  let calls = 0, active = 0, peak = 0;
  const fixture = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/v1/images/generations");
    for await (const _chunk of req) { /* Consume the actual adapter request. */ }
    calls++; active++; peak = Math.max(peak, active);
    res.once("close", () => { active--; });
    if (active === 2) overlap();
    await responses;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [{ b64_json: "fixture-png" }] }));
  });
  await new Promise<void>(resolve => fixture.listen(0, "127.0.0.1", resolve));
  const address = fixture.address();
  assert.ok(address && typeof address !== "string");
  const checkpoints = new Map<string, Array<{ id: string; state: string }>>();
  const results = Promise.allSettled(["first", "second"].map(taskId =>
    mediaExecution.run({ taskId }, () => withImageSubmissionGuard(async (id, entry) => {
      assert.equal(mediaExecution.getStore()?.taskId, taskId);
      const entries = checkpoints.get(taskId) ?? [];
      entries.push({ id, state: entry.state }); checkpoints.set(taskId, entries);
    }, () => generateImage({
      provider: "concurrency-fixture", model: "fixture-image",
      connection: { protocol: "openai-image" },
      baseUrl: `http://127.0.0.1:${address.port}/v1`, apiKey: "fixture-only", prompt: "Room"
    })))
  ));
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([bothArrived, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error("The legacy provider queue serialized two durable jobs")), 3000);
    })]);
    release();
    for (const result of await results) {
      assert.equal(result.status, "fulfilled");
      if (result.status === "fulfilled") assert.equal(result.value.status, "succeeded");
    }
    assert.equal(calls, 2); assert.equal(peak, 2);
    for (const entries of checkpoints.values()) {
      assert.deepEqual(entries.map(entry => entry.state), ["submitted", "succeeded"]);
      assert.equal(entries[0].id, entries[1].id);
    }
    assert.equal(checkpoints.size, 2);
    assert.notEqual(checkpoints.get("first")![0].id, checkpoints.get("second")![0].id);
  } finally {
    clearTimeout(timeout);
    release();
    await results;
    fixture.closeAllConnections();
    await new Promise<void>(resolve => fixture.close(() => resolve()));
  }
});
