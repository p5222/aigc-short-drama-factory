import type { CreateProjectInput } from "@aifilm/shared";
import type { GenerationTask } from "@prisma/client";
import { prisma } from "../db/client.js";
import { generationQueue } from "./generationQueue.js";
import { creationNeedsReview } from "./creationState.js";
import { dispatchPage } from "./boundedDispatch.js";
import { generationRuntimePolicy } from "./runtimePolicy.js";

type DispatchTask = Pick<GenerationTask, "id" | "type" | "projectId" | "userId" | "jobId" | "requestPayload" | "status" | "execution" | "estimatedCredits" | "queuePriority">;

/** The DB transaction creates the reservation + input + deterministic job ID.
 * Redis delivery can then be retried without creating another billable task.
 */
export async function enqueueCreationTask(taskId: string) {
  const task = await prisma.generationTask.findUniqueOrThrow({ where: { id: taskId } });
  return enqueueSnapshot(task);
}

async function enqueueSnapshot(task: DispatchTask) {
  if (!task.projectId || !task.jobId || !task.requestPayload || task.type !== "text") {
    throw new Error("生成请求缺少持久化快照，请回到创作步骤重新提交");
  }
  if (!["pending", "running"].includes(task.status)) return generationQueue.getJob(task.jobId);
  if (task.status === "pending" && creationNeedsReview(task)) return generationQueue.getJob(task.jobId);
  const policy = generationRuntimePolicy();
  return generationQueue.add("create-project", {
    taskId: task.id, projectId: task.projectId, userId: task.userId,
    input: task.requestPayload as unknown as CreateProjectInput, estimatedCredits: task.estimatedCredits
  }, {
    jobId: task.jobId,
    priority: task.queuePriority,
    attempts: policy.attempts,
    backoff: { type: "exponential", delay: policy.backoffMs },
    removeOnComplete: 100, removeOnFail: 100
  });
}

let dispatching = false;
let dispatchCursor: { createdAt: Date; id: string } | undefined;
export async function recoverCreationDispatches() {
  if (dispatching) return;
  dispatching = true;
  try {
    const tasks = await prisma.generationTask.findMany({
      where: { type: "text", status: { in: ["pending", "running"] }, jobId: { startsWith: "creation-" },
        ...(dispatchCursor ? { OR: [{ createdAt: { gt: dispatchCursor.createdAt } }, { createdAt: dispatchCursor.createdAt, id: { gt: dispatchCursor.id } }] } : {}) },
      select: { id: true, type: true, projectId: true, userId: true, jobId: true, requestPayload: true,
        status: true, execution: true, estimatedCredits: true, queuePriority: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 100
    });
    try {
      await dispatchPage(tasks, generationRuntimePolicy().dispatchConcurrency, async task => {
        // Deleted projects cannot be run. The processor rechecks cancellation,
        // lease ownership and submission state before doing billable work.
        if (task.projectId && task.requestPayload && !(await generationQueue.getJob(task.jobId!))) await enqueueSnapshot(task);
      });
    } finally {
      // A failed delivery is revisited on the next full sweep. One invalid job
      // must not indefinitely starve all later pages in a large backlog.
      const last = tasks.at(-1);
      dispatchCursor = tasks.length === 100 && last ? { createdAt: last.createdAt, id: last.id } : undefined;
    }
  } finally { dispatching = false; }
}
