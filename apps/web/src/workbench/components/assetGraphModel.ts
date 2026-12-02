import type { AssetItem, ProjectWorkflow, StoryboardShot } from "@aifilm/shared";
import { resolveShotReferenceAssets } from "@aifilm/shared";

export type AssetGraphNode = {
  id: string;
  kind: "reference" | "shot" | "output";
  title: string;
  detail: string;
  asset?: AssetItem;
  shot?: StoryboardShot;
  missing?: boolean;
  x: number;
  y: number;
};
export type AssetGraphEdge = { source: string; target: string };
export const graphNodeSize = { width: 232, height: 76 };
export const graphPageSize = 12;
const assetTypeLabel: Record<AssetItem["type"], string> = {
  role: "角色", role_derivative: "角色衍生", role_reference: "角色参考",
  scene: "场景", prop: "道具", image: "分镜图", video: "视频",
  audio: "音频", subtitle: "字幕", cover: "封面"
};

function describeAsset(asset: AssetItem) {
  return `${assetTypeLabel[asset.type]}${asset.isHistorical ? " · 历史版本" : ""}`;
}

/** Uses the same effective references as generation, plus stored continuity
 * frames and output IDs. Manual selection never adds inferred references. */
export function buildAssetGraph(workflow: Pick<ProjectWorkflow, "assets" | "storyboards"> & Partial<Pick<ProjectWorkflow, "characters">>, requestedPage = 0, query = "") {
  const assets = new Map(workflow.assets.map(asset => [asset.id, asset]));
  const effectiveReferences = (shot: StoryboardShot) => [...new Set([
    ...shot.referenceAssetIds, ...resolveShotReferenceAssets(workflow, shot).map(asset => asset.id)
  ])];
  const references = (shot: StoryboardShot) => [...new Set([
    ...effectiveReferences(shot), shot.firstFrameAssetId, shot.lastFrameAssetId
  ].filter((id): id is string => Boolean(id)))];
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const shots = workflow.storyboards.filter(shot => !normalizedQuery || [
    `${shot.episodeNo}-${shot.sceneNo}-${shot.shotNo}`, shot.scene, shot.pictureDesc,
    ...references(shot).map(id => assets.get(id)?.name ?? id)
  ].some(text => text.toLocaleLowerCase().includes(normalizedQuery)));
  const pageCount = Math.max(1, Math.ceil(shots.length / graphPageSize));
  const page = Math.max(0, Math.min(pageCount - 1, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 0));
  const visibleShots = shots.slice(page * graphPageSize, (page + 1) * graphPageSize);
  const nodes = new Map<string, AssetGraphNode>();
  const edges: AssetGraphEdge[] = [];
  const rowCounts = { reference: 0, shot: 0, output: 0 };
  const xPositions = { reference: 32, shot: 344, output: 656 };
  const addNode = (node: Omit<AssetGraphNode, "x" | "y">) => {
    if (nodes.has(node.id)) return;
    nodes.set(node.id, { ...node, x: xPositions[node.kind], y: 52 + rowCounts[node.kind]++ * 100 });
  };
  for (const shot of visibleShots) {
    const shotId = `shot:${shot.id}`;
    addNode({ id: shotId, kind: "shot", title: `镜头 ${shot.episodeNo}-${shot.sceneNo}-${shot.shotNo}`, detail: shot.scene || `${shot.duration} 秒`, shot: { ...shot, referenceAssetIds: effectiveReferences(shot) } });
    for (const assetId of references(shot)) {
      const asset = assets.get(assetId);
      const referenceId = `reference:${assetId}`;
      addNode({
        id: referenceId, kind: "reference", asset,
        title: asset?.name || assetId,
        detail: asset ? describeAsset(asset) : "素材不可用",
        missing: !asset
      });
      edges.push({ source: referenceId, target: shotId });
    }
    for (const type of ["image", "video"] as const) {
      const asset = assets.get(`${type}_${shot.id}`);
      if (!asset || asset.isHistorical || asset.type !== type) continue;
      const outputId = `output:${asset.id}`;
      addNode({ id: outputId, kind: "output", asset, shot, title: asset.name, detail: describeAsset(asset) });
      edges.push({ source: shotId, target: outputId });
    }
  }
  return {
    nodes: [...nodes.values()], edges, page, pageCount, totalShots: shots.length,
    width: 920, height: Math.max(260, 52 + Math.max(...Object.values(rowCounts)) * 100)
  };
}
