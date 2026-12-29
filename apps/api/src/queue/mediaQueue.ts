import "../config/env.js";
import { Queue, Worker } from "bullmq";
import type { GenerationTask } from "@prisma/client";
import { prisma } from "../db/client.js";
import { mediaCheckpoint } from "../billing/mediaTask.js";
import { processMediaJob } from "./mediaProcessor.js";
import { readMediaCommand } from "./mediaExecution.js";
import { ensureGenerationQueuePolicy } from "./queuePolicy.js";
import { integerSetting, redisConnectionOptions } from "./runtimePolicy.js";
import { dispatchPage } from "./boundedDispatch.js";
import { mediaSubmissionPolicy } from "./mediaSubmissionBudget.js";

export function mediaRuntimePolicy(env: Record<string, string | undefined> = process.env) {
  return {
    concurrency: integerSetting(env, "MEDIA_CONCURRENCY", 2, 32),
    globalConcurrency: integerSetting(env, "MEDIA_GLOBAL_CONCURRENCY", 2, 128),
    limiter: { max: integerSetting(env, "MEDIA_RATE_LIMIT_MAX", 20, 10_000),
      duration: integerSetting(env, "MEDIA_RATE_LIMIT_DURATION_MS", 60_000, 3_600_000) }
  };
}
const connection = redisConnectionOptions(process.env.REDIS_URL);
export const mediaQueue = new Queue<{ taskId: string }>("media", {
  connection: { ...connection, maxRetriesPerRequest: 1, enableOfflineQueue: false, commandTimeout: 5000 }
});
mediaQueue.on("error", () => console.warn("[media queue] Redis unavailable"));

export async function enqueueMediaTask(task: GenerationTask) {
  if (!readMediaCommand(task.requestPayload) || !["pending", "running"].includes(task.status) || mediaCheckpoint(task).needsReconciliation) return;
  const id = `media-${task.id}`;
  const existing = await mediaQueue.getJob(id);
  if (existing) {
    const state = await existing.getState();
    if (state === "failed" || state === "completed") await existing.retry(state);
    return existing;
  }
  return mediaQueue.add("generate", { taskId: task.id }, { jobId: id, priority: task.queuePriority,
    attempts: 3, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: 100, removeOnFail: 100 });
}
let dispatching = false;
let cursor: { createdAt: Date; id: string } | undefined;
export async function recoverMediaDispatches() {
  if (dispatching) return;
  dispatching = true;
  try {
    const tasks = await prisma.generationTask.findMany({ where: {
      type: { in: ["image", "video", "character"] }, status: { in: ["pending", "running"] }, jobId: { startsWith: "media:" },
      ...(cursor ? { OR: [{ createdAt: { gt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { gt: cursor.id } }] } : {})
    }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 100 });
    try { await dispatchPage(tasks, 8, async task => { await enqueueMediaTask(task); }); }
    finally { const last = tasks.at(-1); cursor = tasks.length === 100 && last ? { createdAt: last.createdAt, id: last.id } : undefined; }
  } finally { dispatching = false; }
}
let worker: Worker<{ taskId: string }> | undefined;
let client: { status: string } | undefined;
let starting: Promise<void> | undefined;
export const getMediaWorkerReady = () => Boolean(client?.status === "ready" && worker?.isRunning() && !worker.isPaused() && !worker.closing);
export async function startMediaWorker() {
  if (getMediaWorkerReady()) return;
  if (starting) return starting;
  starting = (async () => {
    if (worker) await worker.close(true).catch(() => undefined);
    client = undefined;
    const policy = mediaRuntimePolicy();
    const redis = await mediaQueue.backend.client;
    await ensureGenerationQueuePolicy(redis, mediaQueue.keys.meta, policy);
    await ensureGenerationQueuePolicy(redis, `${mediaQueue.keys.meta}:submission-policy`, mediaSubmissionPolicy());
    const next = new Worker<{ taskId: string }>("media", processMediaJob, { connection, concurrency: policy.concurrency, limiter: policy.limiter });
    worker = next;
    next.on("error", () => console.warn("[media worker] Redis unavailable or worker error"));
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      client = await Promise.race([next.waitUntilReady().then(() => next.backend.blockingClient ?? next.backend.client), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Media worker startup timed out")), 10_000);
      })]);
    } catch (error) { await next.close(true).catch(() => undefined); worker = undefined; throw error; }
    finally { if (timer) clearTimeout(timer); }
  })();
  try { await starting; } finally { starting = undefined; }
}
export async function closeMediaWorker() {
  await starting?.catch(() => undefined);
  client = undefined;
  await worker?.close();
  worker = undefined;
}
