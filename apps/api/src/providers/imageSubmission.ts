import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { ImageGenerationResult } from "./types.js";

export type ImageSubmission = { state: "submitted" | "rejected" | "succeeded"; remoteTaskId?: string; imageUrl?: string };
export class ImageSubmissionError extends Error {
  constructor(readonly outcome: "rejected" | "unknown", message: string, options?: ErrorOptions) {
    super(message, options); this.name = "ImageSubmissionError";
  }
}
type Guard = (id: string, entry: ImageSubmission) => Promise<void>;
const guards = new AsyncLocalStorage<Guard>();
const operations = new AsyncLocalStorage<{ id: string; state?: ImageSubmission["state"] }>();

export function withImageSubmissionGuard<T>(guard: Guard, run: () => Promise<T>) { return guards.run(guard, run); }
async function record(entry: ImageSubmission) {
  const operation = operations.getStore();
  if (!operation) throw new Error("Image submission requires an operation context");
  await guards.getStore()?.(operation.id, entry);
  operation.state = entry.state;
}

/** A successful HTTP response is not proof of delivery. Keep the marker until
 * the adapter has an actual output; unknown calls cannot enter fallback paths. */
export async function withImageOperation(run: () => Promise<ImageGenerationResult>): Promise<ImageGenerationResult> {
  if (operations.getStore()) return run();
  return operations.run({ id: randomUUID() }, async () => {
    try {
      const result = await run();
      if (operations.getStore()!.state === "submitted") {
        if (!result.imageUrl) throw new ImageSubmissionError("unknown", "图片提交结果尚未确认，请核对供应商记录。");
        await record({ state: "succeeded", remoteTaskId: result.taskId,
          ...(!result.imageUrl.startsWith("data:") ? { imageUrl: result.imageUrl } : {}) });
      }
      return result;
    } catch (error) {
      if (error instanceof ImageSubmissionError && error.outcome === "rejected") await record({ state: "rejected" });
      const state = operations.getStore()!.state;
      if (state) throw new ImageSubmissionError(state === "rejected" ? "rejected" : "unknown",
        error instanceof Error ? error.message : "生图失败", { cause: error });
      throw error;
    }
  });
}

export async function requestImage(url: string, init: RequestInit, timeoutMs = 180_000): Promise<Response> {
  if (["submitted", "succeeded"].includes(operations.getStore()?.state ?? "")) throw new ImageSubmissionError("unknown", "上次生图提交尚未确认，已停止自动重发。");
  await record({ state: "submitted" });
  let response: Response;
  try { response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) }); }
  catch (cause) { throw new ImageSubmissionError("unknown", "生图请求结果尚未确认，请核对供应商记录。", { cause }); }
  if (!response.ok) {
    if ([400, 401, 402, 403, 404, 405, 413, 415, 422, 429].includes(response.status)) await record({ state: "rejected" });
    else throw new ImageSubmissionError("unknown", `Image request failed: ${response.status}; result unknown, automatic resubmission stopped.`);
  }
  return response;
}

export async function recordImageRemoteTask(remoteTaskId: string) { await record({ state: "submitted", remoteTaskId }); }
export function imageSubmissions(checkpoint: Record<string, unknown>): Record<string, ImageSubmission> {
  return checkpoint.imageSubmissions && typeof checkpoint.imageSubmissions === "object"
    ? checkpoint.imageSubmissions as Record<string, ImageSubmission> : {};
}
export function hasImageExposure(checkpoint: Record<string, unknown>) {
  return Object.values(imageSubmissions(checkpoint)).some(entry => entry.state !== "rejected");
}
