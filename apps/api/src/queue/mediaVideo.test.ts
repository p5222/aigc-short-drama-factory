import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const databaseUrl = process.env.AIFILM_TEST_API_DATABASE_URL;
const redisUrl = process.env.AIFILM_TEST_REDIS_URL;
test("video queue polls the same remote task and separates unknown submissions from rejection", { skip: !databaseUrl || !redisUrl, timeout: 120_000 }, async t => {
  const url = new URL(databaseUrl!), redis = new URL(redisUrl!);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname)); assert.match(url.pathname, /^\/audit_api_[a-z0-9_]+$/i);
  assert.ok(["127.0.0.1", "localhost"].includes(redis.hostname)); assert.ok(Number(redis.pathname.slice(1)) >= 10);
  process.env.AIFILM_LOAD_ENV_FILES = "false"; process.env.DATABASE_URL = databaseUrl; process.env.REDIS_URL = redisUrl;
  process.env.DOUBAO_VIDEO_SUBMIT_POLL_TIMEOUT_MS = "0"; process.env.VIDEO_TASK_REFRESH_TIMEOUT_MS = "100";
  process.env.VIDEO_TASK_REFRESH_INTERVAL_MS = "1";
  const root = await mkdtemp(join(tmpdir(), "manjiao-queued-video-")); process.env.OBJECT_STORAGE_LOCAL_DIR = root;
  const { prisma: db } = await import("../db/client.js");
  const queue = await import("./mediaQueue.js");
  const { runProjectVideoTasks } = await import("../db/repository.js");
  const { mediaCheckpoint } = await import("../billing/mediaTask.js");
  const { persistVideoBuffer } = await import("../storage/objectStorage.js");
  const { QueueEvents } = await import("bullmq");
  const { redisConnectionOptions } = await import("./runtimePolicy.js");
  const events = new QueueEvents("media", { connection: redisConnectionOptions(redisUrl) });
  const original = globalThis.fetch;
  const users: string[] = [], providers: string[] = [], jobs: string[] = [];
  // This fixture checks scheduling/storage identity. The full configuration
  // pipeline separately encodes and probes a real MP4 with FFmpeg.
  const videoUrl = await persistVideoBuffer(Buffer.from("video queue fixture"), "queue-fixture");
  let submissions = 0, queries = 0, mode = "pending";
  globalThis.fetch = async (input, init) => {
    assert.match(String(input), /^https:\/\/video-queue-fixture\.invalid\//);
    if (init?.method === "POST") {
      submissions++;
      if (mode === "submit500") return new Response("internal execution failed", { status: 500 });
      if (mode === "submit400") return new Response("invalid payload", { status: 400 });
      return new Response(JSON.stringify({ id: "original-upstream-task" }));
    }
    queries++; assert.match(String(input), /tasks\/original-upstream-task$/);
    if (mode === "query500") return new Response("query failed", { status: 500 });
    return new Response(JSON.stringify({ status: "succeeded", content: { video_url: videoUrl } }));
  };
  async function fixture(fromCanvas = false) {
    const userId = `video_queue_${randomUUID()}`, projectId = `project_${randomUUID()}`, shotId = `shot_${randomUUID()}`, provider = `video-${randomUUID()}`;
    users.push(userId); providers.push(provider);
    await db.user.create({ data: { id: userId, name: "Video queue fixture", credit: { create: { id: `credit_${userId}`, balance: 1000 } } } });
    await db.modelProvider.create({ data: { id: provider, name: "Fixture", modality: "video", enabled: true, models: ["model"], baseUrl: "https://video-queue-fixture.invalid/v3",
      apiKey: "fixture", capability: { connection: { protocol: "seedance-video", resolution: "720p" } }, costHint: "" } });
    await db.modelPrice.create({ data: { id: `${provider}_price`, providerId: provider, providerName: "Fixture", model: "model", modality: "video", unit: "video_second", unitCredits: 2 } });
    await db.project.create({ data: { id: projectId, userId, name: "Video fixture", type: "test", sourceType: "script", artStyle: "test", videoRatio: "16:9", status: "rendering", videoProvider: provider, videoModel: "model" } });
    await db.storyboard.create({ data: { id: shotId, projectId, episodeNo: 1, sceneNo: 1, shotNo: 1, duration: 5,
      shotSize: "", cameraAngle: "", cameraMovement: "", characters: [], scene: "", pictureDesc: "", dialogue: "", voiceOver: "",
      environmentSound: "", soundEffect: "", imagePrompt: "", videoPrompt: "Static view", referenceAssetIds: [], status: "succeeded" } });
    await db.asset.create({ data: { id: `image_${shotId}`, projectId, type: "image", name: "Frame", description: "", prompt: "",
      referenceUrl: "data:image/png;base64,aW1hZ2U=", status: "succeeded" } });
    const result = fromCanvas ? await (async () => {
      const { quoteShotProduction, submitShotProduction } = await import("../db/shotProduction.js");
      const q = await quoteShotProduction(projectId, shotId, userId);
      assert.equal(q.state, "ready"); assert.equal(q.kind, "video"); assert.equal(q.maximumCredits, 10);
      return { task: await submitShotProduction(projectId, shotId, userId, { revision: q.revision, kind: q.kind, maximumCredits: q.maximumCredits }) };
    })() : await runProjectVideoTasks(projectId, userId, { storyboardIds: [shotId] });
    const jobId = `media-${result.task.id}`; jobs.push(jobId);
    return { userId, projectId, shotId, provider, result, jobId,
      task: () => db.generationTask.findUniqueOrThrow({ where: { id: result.task.id } }),
      account: () => db.creditAccount.findUniqueOrThrow({ where: { userId } }) };
  }
  function delayed(jobId: string) {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { events.off("delayed", handler); reject(new Error("Video did not enter delayed polling")); }, 30_000);
      const handler = (event: { jobId: string }) => { if (event.jobId === jobId) { clearTimeout(timer); events.off("delayed", handler); resolve(); } };
      events.on("delayed", handler);
    });
  }
  try {
    await events.waitUntilReady();
    await t.test("a confirmed canvas video survives delayed query failure and preserves the original quote", async () => {
      mode = "pending";
      const f = await fixture(true), firstDelay = delayed(f.jobId);
      await queue.startMediaWorker();
      await firstDelay;
      assert.equal(submissions, 1); assert.equal(queries, 0);
      assert.equal(mediaCheckpoint(await f.task()).remoteTaskId, "original-upstream-task");
      const quote = (await f.task()).estimatedCredits;
      assert.equal((await f.account()).frozenBalance, quote);
      mode = "query500";
      const secondDelay = delayed(f.jobId);
      const job = await queue.mediaQueue.getJob(f.jobId); assert.ok(job);
      await job.promote(); await secondDelay;
      assert.equal(submissions, 1); assert.equal((await f.account()).frozenBalance, quote);
      assert.equal(mediaCheckpoint(await f.task()).needsReconciliation, false);
      await db.modelPrice.update({ where: { id: `${f.provider}_price` }, data: { unitCredits: 50 } });
      mode = "succeeded"; await job.promote(); await job.waitUntilFinished(events, 30_000);
      assert.equal(submissions, 1); assert.equal((await f.task()).status, "succeeded");
      assert.equal((await f.account()).balance, 1000 - quote); assert.equal((await f.account()).frozenBalance, 0);
      assert.equal((await db.asset.findUniqueOrThrow({ where: { id: `video_${f.shotId}` } })).referenceUrl, videoUrl);
      await queue.closeMediaWorker();
    });
    await t.test("HTTP 500 submission remains frozen and cannot be automatically resubmitted", async () => {
      mode = "submit500";
      const f = await fixture(), before = submissions;
      const job = await queue.mediaQueue.getJob(f.jobId); assert.ok(job);
      await queue.startMediaWorker(); await job.waitUntilFinished(events, 30_000);
      const task = await f.task();
      assert.equal(task.status, "pending"); assert.equal(mediaCheckpoint(task).needsReconciliation, true);
      assert.equal(submissions, before + 1); assert.equal((await f.account()).frozenBalance, task.estimatedCredits);
      await queue.enqueueMediaTask(task); assert.equal(await job.getState(), "completed");
      await queue.closeMediaWorker();
    });
    await t.test("explicit HTTP 400 rejection releases without creating an output", async () => {
      mode = "submit400";
      const f = await fixture();
      const job = await queue.mediaQueue.getJob(f.jobId); assert.ok(job);
      await queue.startMediaWorker(); await job.waitUntilFinished(events, 30_000);
      assert.equal((await f.task()).status, "failed"); assert.equal((await f.account()).frozenBalance, 0);
      assert.equal((await f.account()).balance, 1000);
      await queue.closeMediaWorker();
    });
    await t.test("a legacy pending video adopts the queue without replacing its price or task", async () => {
      mode = "succeeded";
      const f = await fixture(), before = submissions, originalTask = await f.task();
      await (await queue.mediaQueue.getJob(f.jobId))!.remove();
      const { queueCommand: _command, ...legacyPayload } = originalTask.requestPayload as Record<string, object>;
      await db.generationTask.update({ where: { id: originalTask.id }, data: {
        requestPayload: legacyPayload,
        errorReason: JSON.stringify({ kind: "media_checkpoint", metadata: {
          submissionStarted: true, remoteTaskId: "original-upstream-task", provider: f.provider, model: "model"
        } })
      } });
      await db.modelPrice.update({ where: { id: `${f.provider}_price` }, data: { unitCredits: 50 } });
      const adopted = await runProjectVideoTasks(f.projectId, f.userId, { storyboardIds: [f.shotId] });
      assert.equal(adopted.task.id, originalTask.id); assert.equal(adopted.task.status, "pending");
      assert.deepEqual((await f.task()).billingQuote, originalTask.billingQuote);
      const job = await queue.mediaQueue.getJob(f.jobId); assert.ok(job);
      await queue.startMediaWorker(); await job.waitUntilFinished(events, 30_000);
      assert.equal(submissions, before); assert.equal((await f.task()).status, "succeeded");
      assert.equal((await f.account()).balance, 1000 - originalTask.estimatedCredits);
      await queue.closeMediaWorker();
    });
  } finally {
    await queue.closeMediaWorker(); globalThis.fetch = original;
    for (const id of jobs) await (await queue.mediaQueue.getJob(id))?.remove();
    await events.close(); await queue.mediaQueue.close();
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.modelProvider.deleteMany({ where: { id: { in: providers } } });
    await db.$disconnect(); await rm(root, { recursive: true, force: true });
  }
});
