import type { PrismaClient } from "@prisma/client";
import { canvasReferenceTypes, type CanvasLayout, type ProjectCanvas } from "@aifilm/shared";
import { z } from "zod";
import { prisma } from "./client.js";
import { assertNoActiveMedia, lockMediaProject } from "./mediaSource.js";
import { invalidateShotMedia, isHistoricalAssetId } from "./mediaInvalidation.js";

const id = z.string().min(1).max(240);
const coordinate = z.number().finite().min(-100_000).max(100_000);
const references = z.array(id).max(100).refine(ids => new Set(ids).size === ids.length, "参考素材不能重复");
export const canvasSaveSchema = z.object({
  expectedRevision: z.number().int().min(0).max(2_000_000_000),
  layout: z.object({
    positions: z.record(id, z.object({ x: coordinate, y: coordinate }).strict())
      .refine(positions => Object.keys(positions).length <= 5000, "画布节点过多"),
    viewport: z.object({ x: coordinate, y: coordinate, zoom: z.number().finite().min(0.1).max(2) }).strict().optional()
  }).strict(),
  referenceEdits: z.array(z.object({ shotId: id, expectedReferenceAssetIds: references, referenceAssetIds: references,
    expectedReferenceMode: z.enum(["auto", "manual"]), referenceMode: z.literal("manual") }).strict())
    .max(100).refine(edits => new Set(edits.map(edit => edit.shotId)).size === edits.length, "镜头不能重复")
}).strict();

export class CanvasError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const mapCanvas = (row: { projectId: string; revision: number; layout: unknown; updatedAt: Date }): ProjectCanvas =>
  ({ projectId: row.projectId, revision: row.revision, layout: row.layout as CanvasLayout, updatedAt: row.updatedAt.toISOString() });

export async function getProjectCanvas(projectId: string, userId: string, db: PrismaClient = prisma): Promise<ProjectCanvas> {
  const project = await db.project.findFirst({ where: { id: projectId, userId }, select: { canvas: true } });
  if (!project) throw new CanvasError("项目不存在", 404);
  return project.canvas ? mapCanvas(project.canvas) : { projectId, revision: 0, layout: { positions: {} } };
}

/** Layout and reference edits commit together; no generation or billing happens here. */
export async function saveProjectCanvas(projectId: string, userId: string, value: unknown, db: PrismaClient = prisma): Promise<ProjectCanvas> {
  const parsed = canvasSaveSchema.safeParse(value);
  if (!parsed.success) throw new CanvasError("画布内容无效，请检查节点和参考素材。");
  const input = parsed.data;
  return db.$transaction(async tx => {
    await lockMediaProject(tx, projectId, userId);
    const previous = await tx.projectCanvas.findUnique({ where: { projectId } });
    if (input.expectedRevision !== (previous?.revision ?? 0)) throw new CanvasError("画布已在其他页面更新。当前草稿已保留，请下载草稿并重新读取后核对。", 409);
    const [shots, assets] = await Promise.all([
      tx.storyboard.findMany({ where: { projectId }, select: { id: true, referenceAssetIds: true, referenceMode: true, firstFrameAssetId: true, lastFrameAssetId: true } }),
      tx.asset.findMany({ where: { projectId }, select: { id: true, type: true, status: true, referenceUrl: true } })
    ]);
    const byShot = new Map(shots.map(shot => [shot.id, shot]));
    const byAsset = new Map(assets.map(asset => [asset.id, asset]));
    const changed: typeof input.referenceEdits = [];
    for (const edit of input.referenceEdits) {
      const shot = byShot.get(edit.shotId);
      if (!shot) throw new CanvasError("镜头已删除或不属于当前项目。", 409);
      if (shot.referenceMode !== edit.expectedReferenceMode || JSON.stringify(shot.referenceAssetIds) !== JSON.stringify(edit.expectedReferenceAssetIds)) throw new CanvasError("镜头参考素材已更新。当前草稿已保留，请重新读取后核对。", 409);
      if (shot.referenceMode === edit.referenceMode && JSON.stringify(shot.referenceAssetIds) === JSON.stringify(edit.referenceAssetIds)) continue;
      for (const assetId of edit.referenceAssetIds) {
        // Retaining legacy/missing references must not prevent removing one different link.
        if (shot.referenceAssetIds.includes(assetId)) continue;
        const asset = byAsset.get(assetId);
        if (!asset || isHistoricalAssetId(assetId) || !(canvasReferenceTypes as readonly string[]).includes(asset.type) || asset.status !== "succeeded" || !asset.referenceUrl) {
          throw new CanvasError("只能连接本项目可用的当前角色、场景或道具图片。");
        }
      }
      changed.push(edit);
    }
    const nodeIds = new Set(shots.map(shot => `shot:${shot.id}`));
    for (const asset of assets) nodeIds.add(`reference:${asset.id}`);
    for (const shot of shots) {
      for (const assetId of [...shot.referenceAssetIds, shot.firstFrameAssetId, shot.lastFrameAssetId]) if (assetId) nodeIds.add(`reference:${assetId}`);
      for (const type of ["image", "video"]) if (byAsset.has(`${type}_${shot.id}`)) nodeIds.add(`output:${type}_${shot.id}`);
    }
    const previousPositions = (previous?.layout as CanvasLayout | undefined)?.positions ?? {};
    if (Object.keys(input.layout.positions).some(nodeId => !nodeIds.has(nodeId) && !Object.hasOwn(previousPositions, nodeId))) throw new CanvasError("画布包含已删除或其他项目的节点，请重新读取后核对。", 409);
    if (changed.length) {
      await assertNoActiveMedia(tx, projectId);
      await invalidateShotMedia(tx, projectId, changed.map(edit => edit.shotId), { includeImages: true, reason: "画布参考素材已修改" });
      for (const edit of changed) await tx.storyboard.update({ where: { id: edit.shotId }, data: { referenceAssetIds: edit.referenceAssetIds, referenceMode: edit.referenceMode } });
    }
    // Invalidation may archive output IDs; don't keep stale layout entries.
    const [remaining, currentShots] = await Promise.all([
      tx.asset.findMany({ where: { projectId }, select: { id: true } }),
      tx.storyboard.findMany({ where: { projectId }, select: { id: true, referenceAssetIds: true, firstFrameAssetId: true, lastFrameAssetId: true } })
    ]);
    const liveAssets = new Set(remaining.map(asset => asset.id));
    const liveNodes = new Set(currentShots.map(shot => `shot:${shot.id}`));
    for (const assetId of liveAssets) liveNodes.add(`reference:${assetId}`);
    for (const shot of currentShots) {
      for (const assetId of [...shot.referenceAssetIds, shot.firstFrameAssetId, shot.lastFrameAssetId]) if (assetId) liveNodes.add(`reference:${assetId}`);
      for (const type of ["image", "video"]) if (liveAssets.has(`${type}_${shot.id}`)) liveNodes.add(`output:${type}_${shot.id}`);
    }
    const positions = Object.fromEntries(Object.entries(input.layout.positions).filter(([nodeId]) => liveNodes.has(nodeId)));
    const layout = { ...input.layout, positions };
    const row = await tx.projectCanvas.upsert({ where: { projectId },
      create: { projectId, revision: 1, layout },
      update: { revision: { increment: 1 }, layout } });
    return mapCanvas(row);
  }, { timeout: 20_000 });
}
