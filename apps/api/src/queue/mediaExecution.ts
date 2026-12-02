import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { providerRuntimeOptions } from "../providers/connection.js";

export type MediaCommand =
  | { kind: "images"; options: { shotIds?: string[]; forceRegenerate?: boolean } }
  | { kind: "shot-image"; shotId: string }
  | { kind: "scene-image"; assetId: string }
  | { kind: "characters"; options: { characterIds?: string[]; forceRegenerate?: boolean } }
  | { kind: "video"; shotId: string; regenerate: boolean };
export const mediaExecution = new AsyncLocalStorage<{ taskId: string }>();
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]));
  return value;
}
export const mediaFingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(stable(value)) ?? "undefined").digest("hex");

/** Persist only a digest: credentials must never enter a queued job payload. */
export async function mediaConfigurationFingerprint(db: Prisma.TransactionClient, provider: string, model: string) {
  const config = await db.modelProvider.findUnique({ where: { id: provider } });
  const prices = await db.modelPrice.findMany({ where: { providerId: provider, model }, orderBy: { id: "asc" },
    select: { id: true, enabled: true, unit: true, unitCredits: true, billing: true } });
  return mediaFingerprint({ config: config ? { enabled: config.enabled, modality: config.modality, models: config.models, ...providerRuntimeOptions(config) } : null, prices });
}
export function readMediaCommand(payload: unknown): MediaCommand | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const command = (payload as { queueCommand?: MediaCommand }).queueCommand;
  if (!command || !["images", "shot-image", "scene-image", "characters", "video"].includes(command.kind)) return undefined;
  return command;
}
