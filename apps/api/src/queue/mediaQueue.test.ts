import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const databaseUrl = process.env.AIFILM_TEST_API_DATABASE_URL;
const redisUrl = process.env.AIFILM_TEST_REDIS_URL;
test("durable media scheduling preserves submissions, reservations and recovery", { skip: !databaseUrl || !redisUrl, timeout: 180_000 }, async t => {
  const url = new URL(databaseUrl!);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname)); assert.match(url.pathname, /^\/audit_api_[a-z0-9_]+$/i);
  const redis = new URL(redisUrl!);
  assert.ok(["localhost", "127.0.0.1"].includes(redis.hostname)); assert.ok(Number(redis.pathname.slice(1)) >= 10);
  process.env.AIFILM_LOAD_ENV_FILES = "false"; process.env.DATABASE_URL = databaseUrl; process.env.REDIS_URL = redisUrl;
  process.env.IMAGE_RATE_LIMIT_RETRY_ATTEMPTS = "1"; process.env.IMAGE_BATCH_LIMIT = "3";
  const storage = await mkdtemp(join(tmpdir(), "manjiao-media-queue-"));
  process.env.OBJECT_STORAGE_LOCAL_DIR = storage;
  const { prisma: db } = await import("../db/client.js");
  const queue = await import("./mediaQueue.js");
  const { processMediaJob } = await import("./mediaProcessor.js");
  const { generateSceneEnvironmentImage } = await import("../db/storyboardActions.js");
  const { cancelTask, runProjectImageTasks } = await import("../db/repository.js");
  const { mediaCheckpoint } = await import("../billing/mediaTask.js");
  const { mediaSubmissionWait } = await import("./mediaSubmissionBudget.js");
  const { QueueEvents } = await import("bullmq");
  const { redisConnectionOptions } = await import("./runtimePolicy.js");
  const events = new QueueEvents("media", { connection: redisConnectionOptions(redisUrl) });
  const users: string[] = [], jobs: string[] = [];
  const provider = `queue-image-${randomUUID()}`, model = "queue-image-v1";
  const fetchOriginal = globalThis.fetch;
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+lm1sAAAAASUVORK5CYII=";
  let calls = 0;
  let respond: () => Promise<Response> = async () => new Response(JSON.stringify({ data: [{ b64_json: png }] }));
  globalThis.fetch = async (input) => {
    assert.match(String(input), /^https:\/\/media-queue-fixture\.invalid\//);
    calls++;
    return respond();
  };
  async function fixture() {
    const userId = `queue_user_${randomUUID()}`, projectId = `queue_project_${randomUUID()}`, assetId = `queue_scene_${randomUUID()}`;
    users.push(userId);
    await db.user.create({ data: { id: userId, name: "Queue fixture", credit: { create: { id: `credit_${userId}`, balance: 1000 } } } });
    await db.project.create({ data: { id: projectId, userId, name: "Queue fixture", type: "test", sourceType: "script", artStyle: "test", videoRatio: "16:9", status: "asseting", imageProvider: provider, imageModel: model } });
    await db.asset.create({ data: { id: assetId, projectId, type: "scene", name: "Room", description: "", prompt: "Sunlit room", status: "pending" } });
    return { userId, projectId, assetId,
      account: () => db.creditAccount.findUniqueOrThrow({ where: { userId } }),
      submit: async () => {
        const result = await generateSceneEnvironmentImage(projectId, assetId, userId);
        jobs.push(`media-${result.task.id}`);
        assert.equal(result.assetsCreated, 0);
        return db.generationTask.findUniqueOrThrow({ where: { id: result.task.id } });
      } };
  }
  async function processTask(taskId: string) {
    const job = await queue.mediaQueue.getJob(`media-${taskId}`);
    assert.ok(job);
    await processMediaJob(job);
    return db.generationTask.findUniqueOrThrow({ where: { id: taskId } });
  }
  try {
    await events.waitUntilReady();
    await db.modelProvider.create({ data: { id: provider, name: "Queue fixture", modality: "image", models: [model], enabled: true,
      baseUrl: "https://media-queue-fixture.invalid/v1", apiKey: "fixture-only", capability: { connection: { protocol: "openai-image" } }, costHint: "test" } });
    await db.modelPrice.create({ data: { id: `${provider}_price`, providerId: provider, providerName: "Queue fixture", modality: "image", model, unit: "image", unitCredits: 5 } });
    await t.test("confirmed canvas frame delivers only the second of two shots and settles its approved maximum", async () => {
      const f = await fixture(), before = calls;
      const [first, second] = [`${f.projectId}_1`, `${f.projectId}_2`] as const;
      await db.storyboard.createMany({ data: [first, second].map((id, i) => ({
        id, projectId: f.projectId, episodeNo: 1, sceneNo: 1, shotNo: i + 1, duration: 5, shotSize: "", cameraAngle: "", cameraMovement: "",
        characters: [], scene: "", pictureDesc: "Room", dialogue: "", voiceOver: "", environmentSound: "", soundEffect: "",
        imagePrompt: "Room", videoPrompt: "", referenceAssetIds: [], referenceMode: "manual", status: "pending"
      })) });
      const { quoteShotProduction, submitShotProduction } = await import("../db/shotProduction.js");
      const q = await quoteShotProduction(f.projectId, second, f.userId); assert.equal(q.state, "ready"); assert.equal(q.kind, "image");
      const task = await submitShotProduction(f.projectId, second, f.userId, { kind: q.kind, revision: q.revision, maximumCredits: q.maximumCredits });
      jobs.push(`media-${task.id}`); assert.equal(calls, before);
      const finished = await processTask(task.id);
      assert.equal(finished.status, "succeeded"); assert.equal(finished.finalCredits, q.maximumCredits); assert.equal(calls, before + 1);
      assert.equal(await db.asset.count({ where: { id: `image_${first}` } }), 0);
      assert.ok((await db.asset.findUniqueOrThrow({ where: { id: `image_${second}` } })).referenceUrl);
      assert.equal((await f.account()).frozenBalance, 0);
    });
    await t.test("concurrent requests reserve once, enqueue once and return before any paid call", async () => {
      const f = await fixture(), before = calls;
      const [a, b] = await Promise.all([f.submit(), f.submit()]);
      assert.equal(a.id, b.id); assert.equal(a.status, "pending"); assert.equal(calls, before);
      assert.equal((await f.account()).frozenBalance, a.estimatedCredits);
      assert.equal(await db.generationTask.count({ where: { userId: f.userId } }), 1);
      assert.doesNotMatch(JSON.stringify(a.requestPayload), /fixture-only/);
      const completed = await processTask(a.id);
      assert.equal(completed.status, "succeeded"); assert.equal(calls, before + 1);
      assert.equal((await f.account()).balance, 1000 - a.estimatedCredits); assert.equal((await f.account()).frozenBalance, 0);
      await processTask(a.id); assert.equal(calls, before + 1);
    });
    await t.test("a crash before submission recovers the original task and reservation", async () => {
      const f = await fixture(), task = await f.submit(), before = calls;
      await db.generationTask.update({ where: { id: task.id }, data: { status: "running", updatedAt: new Date(Date.now() - 180_000),
        errorReason: JSON.stringify({ kind: "media_checkpoint", metadata: { leaseId: "crashed-before-submit" } }) } });
      assert.equal((await processTask(task.id)).status, "succeeded");
      assert.equal(calls, before + 1); assert.equal((await f.account()).balance, 1000 - task.estimatedCredits);
    });
    await t.test("a crash after submission requires review without resending or refunding", async () => {
      const f = await fixture(), task = await f.submit(), before = calls;
      await db.generationTask.update({ where: { id: task.id }, data: { status: "running", updatedAt: new Date(Date.now() - 180_000),
        errorReason: JSON.stringify({ kind: "media_checkpoint", metadata: { leaseId: "crashed-after-submit", imageSubmissions: { call: { state: "submitted" } } } }) } });
      const pending = await processTask(task.id);
      assert.equal(pending.status, "pending"); assert.equal(mediaCheckpoint(pending).needsReconciliation, true);
      await assert.rejects(cancelTask(task.id, f.userId), /不能取消/);
      await processTask(task.id); assert.equal(calls, before); assert.equal((await f.account()).frozenBalance, task.estimatedCredits);
    });
    await t.test("network loss, unreadable success and HTTP 500 cannot trigger model or endpoint fallback", async () => {
      for (const handler of [
        async (): Promise<Response> => { throw new Error("Connection lost"); },
        async () => new Response("{broken"),
        async () => new Response("upstream 429 network timeout", { status: 500 })
      ]) {
        const f = await fixture(), task = await f.submit(), before = calls;
        respond = handler;
        const pending = await processTask(task.id);
        assert.equal(pending.status, "pending"); assert.equal(mediaCheckpoint(pending).needsReconciliation, true);
        assert.equal(calls, before + 1); assert.equal((await f.account()).frozenBalance, task.estimatedCredits);
        assert.equal((await f.submit()).id, task.id); await processTask(task.id); assert.equal(calls, before + 1);
      }
      respond = async () => new Response(JSON.stringify({ data: [{ b64_json: png }] }));
    });
    await t.test("explicit HTTP rejection releases exactly the original reservation", async () => {
      const f = await fixture(), task = await f.submit(), before = calls;
      respond = async () => new Response("invalid request", { status: 400 });
      assert.equal((await processTask(task.id)).status, "failed"); assert.equal(calls, before + 1);
      assert.equal((await f.account()).balance, 1000); assert.equal((await f.account()).frozenBalance, 0);
      respond = async () => new Response(JSON.stringify({ data: [{ b64_json: png }] }));
    });
    await t.test("configuration and source drift fail before contacting a provider", async () => {
      for (const drift of ["source", "price", "endpoint"]) {
        const f = await fixture(), task = await f.submit(), before = calls;
        if (drift === "source") await db.asset.update({ where: { id: f.assetId }, data: { prompt: "Changed room" } });
        if (drift === "price") await db.modelPrice.update({ where: { id: `${provider}_price` }, data: { unitCredits: 6 } });
        if (drift === "endpoint") await db.modelProvider.update({ where: { id: provider }, data: { baseUrl: "https://changed.invalid/v1" } });
        assert.equal((await processTask(task.id)).status, "failed");
        assert.equal(calls, before); assert.equal((await f.account()).frozenBalance, 0);
        await db.modelPrice.update({ where: { id: `${provider}_price` }, data: { unitCredits: 5 } });
        await db.modelProvider.update({ where: { id: provider }, data: { baseUrl: "https://media-queue-fixture.invalid/v1" } });
      }
    });
    await t.test("a partial image batch retains known output and stops on the first unknown submission", async () => {
      const f = await fixture();
      for (let i = 1; i <= 3; i++) await db.storyboard.create({ data: {
        id: `${f.projectId}_${i}`, projectId: f.projectId, episodeNo: 1, sceneNo: i, shotNo: i, duration: 5,
        shotSize: "", cameraAngle: "", cameraMovement: "", characters: [], scene: "", pictureDesc: "Room", dialogue: "", voiceOver: "",
        environmentSound: "", soundEffect: "", imagePrompt: "Room", videoPrompt: "", referenceAssetIds: [], referenceMode: "manual", status: "pending"
      } });
      const result = await runProjectImageTasks(f.projectId, f.userId);
      jobs.push(`media-${result.task.id}`);
      const before = calls;
      respond = async () => { if (calls === before + 2) throw new Error("lost second response"); return new Response(JSON.stringify({ data: [{ b64_json: png }] })); };
      const pending = await processTask(result.task.id);
      assert.equal(calls, before + 2); assert.equal(pending.status, "pending");
      assert.equal((mediaCheckpoint(pending).savedImages as unknown[]).length, 1);
      assert.equal((await f.account()).frozenBalance, result.task.estimatedCredits); assert.equal((await f.account()).balance, 1000);
      assert.equal(await db.asset.count({ where: { projectId: f.projectId, type: "image" } }), 0);
      respond = async () => new Response(JSON.stringify({ data: [{ b64_json: png }] }));
    });
    await t.test("atomic provider admission shares one budget across concurrent replicas", async () => {
      const key = `media-admission-test-${randomUUID()}`, client = await queue.mediaQueue.backend.client;
      const policy = { globalConcurrency: 1, limiter: { max: 3, duration: 3_600_000 } };
      try {
        const waits = await Promise.all(Array.from({ length: 20 }, () => mediaSubmissionWait(client, key, policy)));
        assert.equal(waits.filter(wait => wait === 0).length, 3);
        assert.ok(waits.filter(wait => wait > 0).every(wait => wait <= policy.limiter.duration));
      } finally { await client.del(key); }
    });
    await t.test("canceling untouched queued work releases once and a late worker cannot submit", async () => {
      const f = await fixture(), task = await f.submit(), before = calls;
      const { mapTask } = await import("../db/mappers.js");
      assert.equal(mapTask(task).cancelable, true);
      assert.equal((await cancelTask(task.id, f.userId)).status, "canceled");
      assert.equal((await cancelTask(task.id, f.userId)).status, "canceled");
      await processTask(task.id);
      assert.equal(calls, before); assert.equal((await f.account()).frozenBalance, 0); assert.equal((await f.account()).balance, 1000);
    });
    await t.test("the real BullMQ worker delivers queued work and restarts cleanly", async () => {
      // Remove already-tested waiting jobs before exercising the live consumer.
      for (const id of new Set(jobs)) await (await queue.mediaQueue.getJob(id))?.remove();
      const f = await fixture(), task = await f.submit();
      const job = await queue.mediaQueue.getJob(`media-${task.id}`); assert.ok(job);
      await Promise.all([queue.startMediaWorker(), queue.startMediaWorker()]);
      await job.waitUntilFinished(events, 30_000);
      assert.equal((await db.generationTask.findUniqueOrThrow({ where: { id: task.id } })).status, "succeeded");
      assert.equal(queue.getMediaWorkerReady(), true);
      await queue.closeMediaWorker(); assert.equal(queue.getMediaWorkerReady(), false);
      await queue.startMediaWorker(); assert.equal(queue.getMediaWorkerReady(), true);
    });
  } finally {
    await queue.closeMediaWorker();
    globalThis.fetch = fetchOriginal;
    for (const id of new Set(jobs)) await (await queue.mediaQueue.getJob(id))?.remove();
    await events.close(); await queue.mediaQueue.close();
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.modelProvider.deleteMany({ where: { id: provider } });
    await db.$disconnect(); await rm(storage, { recursive: true, force: true });
  }
});
