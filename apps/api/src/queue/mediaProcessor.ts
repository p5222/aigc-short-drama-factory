import { DelayedError, type Job } from "bullmq";
import { prisma } from "../db/client.js";
import { lockTaskCredits, releaseTaskCredits } from "../billing/taskCredits.js";
import { mediaCheckpoint } from "../billing/mediaTask.js";
import { hasImageExposure } from "../providers/imageSubmission.js";
import { mediaExecution, readMediaCommand } from "./mediaExecution.js";
import type { GenerationTask, PrismaClient } from "@prisma/client";

/** Only untouched/pre-submission tasks may release on dispatch failure. */
export async function failUnclaimedMediaTask(snapshot: GenerationTask, error: unknown, db: PrismaClient = prisma) {
  await db.$transaction(async tx => {
    const { task } = await lockTaskCredits(tx, snapshot.id, snapshot.userId);
    if (!["pending", "running"].includes(task.status) || task.updatedAt.getTime() !== snapshot.updatedAt.getTime()) return;
    const checkpoint = mediaCheckpoint(task);
    const message = error instanceof Error ? error.message : "媒体任务执行失败";
    const exposed = checkpoint.submissionStarted || hasImageExposure(checkpoint) || checkpoint.remoteTaskId || checkpoint.remoteVideoUrl;
    if (!exposed) await releaseTaskCredits(tx, { taskId: task.id, userId: task.userId, description: "排队任务未提交，释放冻结积分" });
    await tx.generationTask.update({ where: { id: task.id }, data: {
      status: exposed ? "pending" : "failed",
      errorReason: JSON.stringify({ kind: "media_checkpoint", metadata: { ...checkpoint,
        needsReconciliation: Boolean(exposed && !(checkpoint.remoteTaskId || checkpoint.remoteVideoUrl)), lastError: message } })
    } });
  });
}

export async function executeMediaCommand(task: GenerationTask) {
  if (!task.projectId) throw new Error("项目已删除");
  const command = readMediaCommand(task.requestPayload);
  if (!command) throw new Error("媒体任务缺少操作快照");
  return mediaExecution.run({ taskId: task.id }, async () => {
    const { projectId, userId } = task;
    if (command.kind === "images" || command.kind === "video") {
      const repository = await import("../db/repository.js");
      return command.kind === "images"
        ? repository.runProjectImageTasks(projectId!, userId, command.options)
        : repository.runProjectVideoTasks(projectId!, userId, { storyboardIds: [command.shotId], regenerate: command.regenerate });
    }
    const actions = await import("../db/storyboardActions.js");
    if (command.kind === "shot-image") return actions.regenerateStoryboardShotImage(projectId!, command.shotId, userId);
    if (command.kind === "scene-image") return actions.generateSceneEnvironmentImage(projectId!, command.assetId, userId);
    return actions.generateCharacterReferenceImages(projectId!, userId, command.options);
  });
}

export async function processMediaJob(job: Job<{ taskId: string }>, token?: string) {
  const delay = async (ms: number): Promise<never> => {
    await job.moveToDelayed(Date.now() + ms, token);
    throw new DelayedError();
  };
  const task = await prisma.generationTask.findUnique({ where: { id: job.data.taskId } });
  if (!task || !["pending", "running"].includes(task.status) || mediaCheckpoint(task).needsReconciliation) return;
  if (task.status === "running" && task.updatedAt.getTime() > Date.now() - 120_000) return delay(30_000);
  try {
    await executeMediaCommand(task);
    // A changed target selection can legitimately skip an operation before it
    // reaches runMediaTask; close its untouched reservation in that case.
    await failUnclaimedMediaTask(task, new Error("排队期间生成范围已变化，请重新确认。"));
  } catch (error) { await failUnclaimedMediaTask(task, error); }
  const latest = await prisma.generationTask.findUnique({ where: { id: task.id } });
  if (!latest || !["pending", "running"].includes(latest.status)) return;
  const checkpoint = mediaCheckpoint(latest);
  if (checkpoint.needsReconciliation) return;
  if (checkpoint.remoteTaskId || checkpoint.remoteVideoUrl) return delay(15_000);
  if (latest.status === "running") return delay(30_000);
}
