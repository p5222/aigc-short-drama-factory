import type { AssetItem, CharacterProfile, StoryboardShot } from "./index.js";

export type ReferenceAsset = Pick<AssetItem, "id" | "name" | "type" | "description" | "prompt" | "referenceUrl" | "relatedCharacterId">;
const historical = (id: string) => id.startsWith("asset_history_") || /_history_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** One resolver for provider inputs and the editor, including legacy automatic selection. */
export function resolveShotReferenceAssets(
  workflow: { assets: ReferenceAsset[]; characters?: Pick<CharacterProfile, "id" | "name" | "referenceAssetId">[] },
  shot: Pick<StoryboardShot, "referenceAssetIds" | "referenceMode" | "characters" | "scene">,
  assetById = new Map(workflow.assets.map(asset => [asset.id, asset]))
): ReferenceAsset[] {
  const references = shot.referenceAssetIds.map(id => assetById.get(id))
    .filter((asset): asset is ReferenceAsset => Boolean(asset?.referenceUrl || asset?.prompt || asset?.description));
  if (shot.referenceMode === "manual") return references;
  const normalized = (value: string) => value.replace(/身份板|角色|关键场景|主场景|场景[:：]?/g, "").replace(/\s+/g, "").toLowerCase();
  const add = (asset: ReferenceAsset | undefined) => {
    if (asset && !references.some(item => item.id === asset.id)) references.push(asset);
  };
  for (const name of shot.characters ?? []) {
    const character = workflow.characters?.find(item => normalized(name).includes(normalized(item.name)) || normalized(item.name).includes(normalized(name)));
    if (!character) continue;
    const candidates = workflow.assets.filter(asset => !historical(asset.id) && asset.relatedCharacterId === character.id && (asset.type === "role" || asset.type === "role_derivative"));
    add(candidates.find(asset => asset.id === character.referenceAssetId && asset.referenceUrl) ?? candidates.find(asset => asset.referenceUrl));
  }
  const sceneName = normalized(shot.scene ?? "");
  add(workflow.assets.filter(asset => !historical(asset.id) && (asset.type === "scene" || asset.type === "prop"))
    .find(asset => sceneName.includes(normalized(asset.name)) || normalized(asset.name).includes(sceneName)));
  return references;
}
