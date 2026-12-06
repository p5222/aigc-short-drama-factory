import type { GenerationTask, Prisma, PrismaClient } from "@prisma/client";
import { estimateImageCredits, imageOutputQualityOptions, imageOutputSizeOptions, inspectModelPrice, isPersistedPlayableVideoReference,
  normalizeImageOutputQuality, normalizeImageOutputSize, storedProviderConnection,
  type ShotProductionConfirmation, type ShotProductionQuote, type TaskBillingQuote } from "@aifilm/shared";
import { prisma } from "./client.js";
import { captureMediaSource, loadMediaWorkflow, lockMediaProject, MediaSourceConflict, TERMINAL_MEDIA_STATUSES } from "./mediaSource.js";
import { assertProductionMediaProvider, blocksMediaScope, createMediaReservation, type MediaTaskInput } from "../billing/mediaTask.js";
import { quoteTaskReservation } from "../billing/taskCredits.js";
import { quotePrice } from "../billing/pricing.js";
import { getModelQuotaDecision } from "../providers/modelQuota.js";
import { videoBillingInput } from "../providers/video.js";
import { mediaConfigurationFingerprint, mediaFingerprint, type MediaCommand } from "../queue/mediaExecution.js";
import { taskReviewRequired } from "./taskPresentation.js";
import { mapTask } from "./mappers.js";
import { inheritsShotTail } from "./mediaInvalidation.js";

type Plan = { quote: ShotProductionQuote; reservation?: {
  input: MediaTaskInput; command: MediaCommand; config: string; billing: string
} };
const stale = () => new MediaSourceConflict("镜头、任务或报价已变化，请重新查看报价。");
const terms = ({ quotedAt: _time, ...rest }: TaskBillingQuote) => mediaFingerprint(rest);

async function prepare(tx: Prisma.TransactionClient, userId: string, projectId: string, shotId: string): Promise<Plan> {
  const workflow = await loadMediaWorkflow(tx, userId, projectId);
  const shot = workflow?.storyboards.find(s => s.id === shotId);
  if (!workflow || !shot) throw new MediaSourceConflict("镜头不存在或无权访问。");
  const { project } = workflow;
  const status = (state: "waiting" | "blocked" | "complete", message: string): Plan => ({ quote: { projectId, shotId, state, message } });
  const image = workflow.assets.find(a => a.id === `image_${shotId}` && a.type === "image" && !a.isHistorical);
  const video = workflow.assets.find(a => a.id === `video_${shotId}` && a.type === "video" && !a.isHistorical);
  const hasFrame = image?.status === "succeeded" && /^(?:https?:\/\/|\/storage\/|data:image\/)/i.test(image.referenceUrl ?? "");
  const kind = hasFrame ? "video" : "image";
  const scope = kind === "image" ? "image" : `video:${shotId}`;
  const jobId = `media:${scope}`;
  const active = await tx.generationTask.findMany({ where: { projectId, status: { notIn: TERMINAL_MEDIA_STATUSES } },
    select: { jobId: true, type: true, status: true, errorReason: true, execution: true } });
  const blocking = active.filter(task => blocksMediaScope(task, kind, jobId));
  if (blocking.some(taskReviewRequired)) return status("blocked", "已有任务结果待核对，积分保持原状态。请在任务中心查看。");
  if (blocking.length) return status("waiting", "项目有生成任务进行中，请稍后查看进度。");
  if (isPersistedPlayableVideoReference(video?.referenceUrl)) return status("complete", "这一镜已有视频，可打开分镜查看。");
  if (workflow.storyboards.some(child => inheritsShotTail(child, shot))) return status("blocked", "其他镜头正在承接这一镜的尾帧，请打开分镜核对衔接关系。");
  if (!hasFrame && image?.status === "succeeded") return status("blocked", "当前首帧不可用，请在分镜中修复首帧。");
  const provider = (kind === "image" ? project.imageProvider || process.env.IMAGE_PROVIDER : project.videoProvider || process.env.VIDEO_PROVIDER)
    || (kind === "image" ? "mock" : "dashscope-video");
  const route = await tx.modelProvider.findUnique({ where: { id: provider } });
  const model = (kind === "image" ? project.imageModel : project.videoModel) || route?.models[0];
  if (!route || !model) return status("blocked", "请先在分镜中选择可用模型。");
  try { assertProductionMediaProvider(route, provider, model, kind); }
  catch { return status("blocked", "项目模型当前不可用，请在分镜中更换渠道或联系管理员。"); }
  if (!(await getModelQuotaDecision(provider, model)).available) return status("blocked", "模型额度已用尽或正在冷却，请稍后查看。");
  const prices = await tx.modelPrice.findMany({ where: { providerId: provider, model, modality: kind, enabled: true }, take: 2 });
  const { price } = inspectModelPrice(prices, { providerId: provider, model, modality: kind });
  if (!price) return status("blocked", "模型尚无有效报价，请联系管理员核对。");
  const billingInput = kind === "video" ? videoBillingInput(provider, shot.duration, project.videoRatio, storedProviderConnection(route.capability)) : undefined;
  const size = normalizeImageOutputSize(project.imageSize), quality = normalizeImageOutputQuality(project.imageQuality);
  const estimatedCredits = price.billing ? await quotePrice(price, billingInput ?? { images: 1 }, tx)
    : billingInput ? billingInput.seconds! * price.unitCredits : estimateImageCredits(price.unitCredits, size, quality);
  const source = captureMediaSource(workflow, kind, [shotId]);
  const input = { userId, projectId, projectName: project.name, provider, model, type: kind, scope, estimatedCredits, source, billingInput,
    title: `镜头 ${shot.episodeNo}-${shot.sceneNo}-${shot.shotNo} ${kind === "image" ? "首帧" : "视频"}生成` };
  const [bill, config, last, account] = await Promise.all([
    quoteTaskReservation(tx, { ...input, requestPayload: { billingInput } }),
    mediaConfigurationFingerprint(tx, provider, model),
    tx.generationTask.findFirst({ where: { projectId, jobId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } }),
    tx.creditAccount.findUniqueOrThrow({ where: { userId }, select: { balance: true, frozenBalance: true } })
  ]);
  const billing = terms(bill);
  const revision = mediaFingerprint({ version: 1, userId, source, config, billing, last: last?.id, billingInput });
  const specification = billingInput ? [ `${billingInput.seconds} 秒`, billingInput.resolution ].filter(Boolean).join(" · ")
    : [imageOutputSizeOptions.find(o => o.value === size)?.label, imageOutputQualityOptions.find(o => o.value === quality)?.label].join(" · ");
  return { quote: { projectId, shotId, kind, state: "ready", revision, provider, model, specification,
    maximumCredits: bill.maximumCredits, availableCredits: account.balance - account.frozenBalance,
    ...(kind === "video" ? { firstFrameUrl: image?.referenceUrl } : {}) },
    reservation: { input, config, billing, command: kind === "image" ? { kind: "images", options: { shotIds: [shotId] } } : { kind: "video", shotId, regenerate: false } } };
}

export function quoteShotProduction(projectId: string, shotId: string, userId: string, db: PrismaClient = prisma) {
  return db.$transaction(async tx => (await prepare(tx, userId, projectId, shotId)).quote, { isolationLevel: "RepeatableRead", timeout: 15_000 });
}

export async function submitShotProduction(projectId: string, shotId: string, userId: string, confirmation: ShotProductionConfirmation,
  db: PrismaClient = prisma, dispatch = async (task: GenerationTask) => { await (await import("../queue/mediaQueue.js")).enqueueMediaTask(task); }) {
  const taskId = `task_canvas_${mediaFingerprint({ projectId, shotId, userId, ...confirmation })}`;
  const result = await db.$transaction(async tx => {
    await lockMediaProject(tx, projectId, userId);
    const existing = await tx.generationTask.findFirst({ where: { id: taskId, projectId, userId } });
    if (existing) return { task: existing, replay: true };
    const { quote, reservation } = await prepare(tx, userId, projectId, shotId);
    if (!reservation || quote.state !== "ready" || quote.revision !== confirmation.revision || quote.kind !== confirmation.kind
      || quote.maximumCredits !== confirmation.maximumCredits) throw stale();
    const task = await createMediaReservation(tx, reservation.input, { id: taskId, command: reservation.command, configurationFingerprint: reservation.config });
    if (terms(task.billingQuote as unknown as TaskBillingQuote) !== reservation.billing
      || await mediaConfigurationFingerprint(tx, reservation.input.provider, reservation.input.model) !== reservation.config) throw stale();
    return { task, replay: false };
  }, { timeout: 15_000 });
  // Only after commit. Redis outages are recovered by the existing durable outbox.
  if (!result.replay) await dispatch(result.task).catch(() => console.warn("[canvas] media dispatch saved for recovery"));
  return mapTask(result.task);
}
