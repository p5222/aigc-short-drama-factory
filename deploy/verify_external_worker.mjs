// Runs only against an isolated database and a freshly created disposable Redis.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { performance } from "node:perf_hooks";

const database = new URL(process.env.DATABASE_URL);
assert.equal(database.hostname, "127.0.0.1");
assert.match(database.pathname, /^\/audit_api_[a-z0-9_]+$/);
assert.equal(process.env.WORKER_SMOKE_ISOLATED, "true");
const { prisma: db } = await import("/app/apps/api/dist/db/client.js");
const { mediaQueue } = await import("/app/apps/api/dist/queue/mediaQueue.js");
const { mediaCheckpoint } = await import("/app/apps/api/dist/billing/mediaTask.js");
const base = "http://127.0.0.1:4088";
const children = new Set();
const logs = new Map();
const userId = `worker_smoke_${crypto.randomUUID()}`;
const token = crypto.randomBytes(32).toString("hex");
const provider = `worker-fixture-${crypto.randomUUID()}`, model = "worker-image-v1";
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+lm1sAAAAASUVORK5CYII=";
let calls = 0, active = 0, peak = 0, hold = false;
let releaseFirstWave;
const firstWave = new Promise(resolve => { releaseFirstWave = resolve; });
const fixture = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/v1/images/generations") { res.writeHead(404).end(); return; }
  for await (const _chunk of req) { /* Consume the real adapter request. */ }
  calls++; active++; peak = Math.max(peak, active);
  res.once("close", () => { active--; });
  if (hold) return;
  // Keep the first request open until the second lane reaches the provider.
  // A short response delay alone makes peak overlap depend on CI scheduling.
  if (active >= 2) releaseFirstWave();
  if (calls <= 2) await firstWave;
  await delay(350);
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ data: [{ b64_json: png }] }));
});
await new Promise(resolve => fixture.listen(0, "127.0.0.1", resolve));
const fixturePort = fixture.address().port;

async function until(check, message, timeout = 60_000) {
  const start = performance.now();
  while (performance.now() - start < timeout) {
    if (await check()) return;
    await delay(100);
  }
  throw new Error(message);
}
function start(file, env = {}) {
  const child = spawn(process.execPath, [`/app/apps/api/dist/${file}.js`], {
    cwd: "/app", env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"]
  });
  children.add(child); logs.set(child, "");
  for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => {
    logs.set(child, (logs.get(child) + chunk.toString()).slice(-12000));
  });
  child.once("exit", () => children.delete(child));
  return child;
}
async function stop(child, signal = "SIGTERM") {
  if (child.exitCode !== null || child.signalCode !== null) {
    if (signal === "SIGTERM") assert.equal(child.exitCode, 0, logs.get(child));
    return;
  }
  const exited = new Promise(resolve => child.once("exit", (code, received) => resolve({ code, received })));
  child.kill(signal);
  let timer;
  const result = await Promise.race([exited, new Promise((_, reject) => {
    timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("Worker shutdown timed out")); }, 15_000);
  })]).finally(() => clearTimeout(timer));
  if (signal === "SIGTERM") assert.equal(result.code, 0, logs.get(child));
}
async function ready() {
  try { return await fetch(`${base}/ready`, { signal: AbortSignal.timeout(2500) }); } catch { return undefined; }
}
async function workerReady(port, revision = process.env.APP_REVISION) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/ready`, { signal: AbortSignal.timeout(2500) });
    const result = await response.json();
    return response.ok && result.ok === true && result.revision === revision;
  } catch { return false; }
}
async function request(path, body) {
  const response = await fetch(base + path, { method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15_000) });
  const result = await response.json();
  assert.ok(response.ok, JSON.stringify(result));
  return result;
}
async function newProject() {
  const id = `worker_project_${crypto.randomUUID()}`, assetId = `${id}_scene`;
  await db.project.create({ data: { id, userId, name: "Worker fixture", type: "test", sourceType: "script",
    artStyle: "test", videoRatio: "16:9", status: "asseting", imageProvider: provider, imageModel: model,
    assets: { create: { id: assetId, type: "scene", name: "Room", description: "", prompt: `Sunlit room ${id}`, status: "pending" } } } });
  return { id, submit: () => request(`/api/projects/${id}/scenes/${assetId}/image/generate`, {}) };
}
const summary = {};
try {
  assert.equal((await mediaQueue.getJobCounts()).active, 0);
  await db.user.create({ data: { id: userId, name: "Worker fixture", role: "creator", status: "active",
    credit: { create: { id: `credit_${userId}`, balance: 10000 } },
    sessions: { create: { id: `session_${userId}`, tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 600_000) } } } });
  await db.modelProvider.create({ data: { id: provider, name: "Worker fixture", modality: "image", models: [model],
    enabled: true, baseUrl: `http://127.0.0.1:${fixturePort}/v1`, apiKey: "fixture-only",
    capability: { connection: { protocol: "openai-image" } }, costHint: "test" } });
  await db.modelPrice.create({ data: { id: `${provider}_price`, providerId: provider, providerName: "Worker fixture",
    modality: "image", model, unit: "image", unitCredits: 5 } });
  const api = start("server", { API_PORT: "4088", GENERATION_WORKER_MODE: "external" });
  await until(async () => (await ready())?.status === 503, "API must fail readiness without an external worker");
  const first = await newProject();
  const duplicates = await Promise.all(Array.from({ length: 8 }, () => first.submit()));
  const taskId = duplicates[0].task.id;
  assert.ok(duplicates.every(result => result.task.id === taskId));
  assert.equal(calls, 0);
  assert.equal(await db.generationTask.count({ where: { userId } }), 1);
  const original = await db.generationTask.findUniqueOrThrow({ where: { id: taskId } });
  assert.equal((await db.creditAccount.findUniqueOrThrow({ where: { userId } })).frozenBalance, original.estimatedCredits);
  for (let i = 0; i < 11; i++) await (await newProject()).submit();

  const workerA = start("worker", { GENERATION_WORKER_HEALTH_PORT: "4089" });
  const workerB = start("worker", { GENERATION_WORKER_HEALTH_PORT: "4090" });
  await until(async () => await workerReady(4089) && await workerReady(4090), "Both worker processes must become ready");
  await until(async () => (await ready())?.ok, "API must recognize same-revision workers");
  assert.equal(await mediaQueue.getGlobalConcurrency(), 2);
  await until(() => peak >= 2, "Two provider requests must overlap at the shared concurrency limit", 30_000);
  await until(async () => await db.generationTask.count({ where: { userId, status: "succeeded" } }) === 12,
    "Both workers must finish the original queued tasks", 120_000);
  assert.equal(calls, 12); assert.equal(peak, 2);
  assert.equal((await db.creditAccount.findUniqueOrThrow({ where: { userId } })).frozenBalance, 0);
  summary.replicas = 2; summary.delivered = 12; summary.duplicateRequests = 8; summary.peakSupplierConcurrency = peak;
  await stop(workerA); await stop(workerB);
  await until(async () => (await ready())?.status === 503, "Graceful stop must remove worker readiness");
  assert.ok(await request("/api/tasks"));

  // The HTTP API accepts a durable task even while all workers are stopped.
  hold = true;
  const crashFixture = await newProject(), submitted = await crashFixture.submit();
  const crashWorker = start("worker", { GENERATION_WORKER_HEALTH_PORT: "4089" });
  await until(() => calls === 13, "Provider must receive one real POST before forced termination");
  await stop(crashWorker, "SIGKILL");
  fixture.closeAllConnections();
  await until(async () => (await ready())?.status === 503, "Killed worker heartbeat must expire", 40_000);
  assert.equal((await db.generationTask.findUniqueOrThrow({ where: { id: submitted.task.id } })).status, "running");
  // Advance only the isolated DB lease; BullMQ still exercises its real stalled
  // lock recovery (30 seconds) and the persisted paid-submission checkpoint.
  await db.generationTask.update({ where: { id: submitted.task.id }, data: { updatedAt: new Date(Date.now() - 180_000) } });
  const recovered = start("worker", { GENERATION_WORKER_HEALTH_PORT: "4089" });
  await until(async () => mediaCheckpoint(await db.generationTask.findUniqueOrThrow({ where: { id: submitted.task.id } })).needsReconciliation,
    "Restart must retain a paid unknown without another supplier POST", 95_000);
  assert.equal(calls, 13);
  assert.equal((await db.creditAccount.findUniqueOrThrow({ where: { userId } })).frozenBalance, submitted.task.estimatedCredits);
  await stop(recovered);
  // An earlier release must not make the current API ready.
  const oldWorker = start("worker", { APP_REVISION: "previous-release-fixture", GENERATION_WORKER_HEALTH_PORT: "4089" });
  await until(() => workerReady(4089, "previous-release-fixture"), "Old revision fixture must start");
  assert.equal((await ready()).status, 503);
  await stop(oldWorker); await stop(api);
  summary.crashSubmissionCount = 1; summary.unknownReservationPreserved = true;
  summary.heartbeatExpired = true; summary.revisionIsolation = true; summary.gracefulShutdown = true;
  console.log(JSON.stringify({ check: "external-worker-runtime", ...summary }));
} catch (error) {
  for (const [child, output] of logs) console.error(`child ${child.pid}: ${output}`);
  throw error;
} finally {
  await Promise.allSettled([...children].map(child => stop(child, "SIGKILL")));
  fixture.closeAllConnections(); await new Promise(resolve => fixture.close(resolve));
  await mediaQueue.close();
  await db.user.deleteMany({ where: { id: userId } });
  await db.modelProvider.deleteMany({ where: { id: provider } });
  await db.$disconnect();
}
