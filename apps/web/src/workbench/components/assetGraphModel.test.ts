import assert from "node:assert/strict";
import test from "node:test";
import type { AssetItem, StoryboardShot } from "@aifilm/shared";
import { buildAssetGraph, graphPageSize } from "./assetGraphModel.ts";

const asset = (id: string, overrides: Partial<AssetItem> = {}): AssetItem => ({
  id, projectId: "p", name: id, type: "role", description: "", prompt: "", status: "succeeded", ...overrides
});
const shot = (id: string, overrides: Partial<StoryboardShot> = {}): StoryboardShot => ({
  id, projectId: "p", episodeNo: 1, sceneNo: 1, shotNo: 1, duration: 5,
  shotSize: "", cameraAngle: "", cameraMovement: "", characters: [], scene: "书店",
  pictureDesc: "", dialogue: "", voiceOver: "", environmentSound: "", soundEffect: "",
  imagePrompt: "", videoPrompt: "", referenceAssetIds: [], status: "pending", ...overrides
});

test("graph follows stored references, preserves history, exposes missing assets, and never mutates data", () => {
  const workflow = {
    assets: [
      asset("role-a"), asset("old-a", { isHistorical: true }), asset("not-referenced", { name: "书店" }),
      asset("image_s1", { type: "image" }), asset("video_s1", { type: "video", isHistorical: true })
    ],
    storyboards: [shot("s1", { referenceAssetIds: ["role-a", "role-a", "old-a", "missing"], firstFrameAssetId: "role-a", lastFrameAssetId: "old-a" })]
  };
  const before = structuredClone(workflow);
  const graph = buildAssetGraph(workflow);
  assert.deepEqual(graph.edges, [
    { source: "reference:role-a", target: "shot:s1" },
    { source: "reference:old-a", target: "shot:s1" },
    { source: "reference:missing", target: "shot:s1" },
    { source: "shot:s1", target: "output:image_s1" }
  ]);
  assert.match(graph.nodes.find(node => node.id === "reference:old-a")!.detail, /历史版本/);
  assert.equal(graph.nodes.find(node => node.id === "reference:missing")!.missing, true);
  assert.equal(graph.nodes.some(node => node.asset?.id === "not-referenced"), false);
  assert.deepEqual(workflow, before);
});

test("pagination retains every shot without dropping references on shared assets", () => {
  const workflow = {
    assets: [asset("role-a")],
    storyboards: Array.from({ length: graphPageSize * 2 + 1 }, (_, i) => shot(`s${i}`, { shotNo: i + 1, referenceAssetIds: ["role-a"] }))
  };
  const seen = new Set<string>();
  for (let page = 0; page < 3; page += 1) {
    const graph = buildAssetGraph(workflow, page);
    assert.equal(graph.nodes.filter(node => node.kind === "reference").length, 1);
    for (const node of graph.nodes.filter(node => node.kind === "shot")) seen.add(node.shot!.id);
  }
  assert.equal(seen.size, workflow.storyboards.length);
  assert.equal(buildAssetGraph(workflow, 500).page, 2);
  assert.equal(buildAssetGraph(workflow, -2).page, 0);
  assert.equal(buildAssetGraph(workflow, NaN).page, 0);
});

test("search uses referenced asset names, not unrelated assets, and handles empty results", () => {
  const workflow = { assets: [asset("role-a", { name: "林初" }), asset("role-b", { name: "路人" })], storyboards: [
    shot("s1", { referenceAssetIds: ["role-a"] }), shot("s2", { scene: "码头" })
  ] };
  assert.deepEqual(buildAssetGraph(workflow, 0, " 林初 ").nodes.filter(node => node.kind === "shot").map(node => node.shot!.id), ["s1"]);
  assert.equal(buildAssetGraph(workflow, 0, "路人").nodes.length, 0);
  assert.equal(buildAssetGraph(workflow, 0, "码头").totalShots, 1);
  assert.deepEqual(buildAssetGraph({ assets: [], storyboards: [] }).edges, []);
});

test("canvas and provider share automatic references, and manual removal stays removed", () => {
  const workflow = { characters: [{ id: "c1", name: "林初" }], assets: [
    asset("role-c1", { relatedCharacterId: "c1", referenceUrl: "/storage/role.png" }),
    asset("scene-book", { type: "scene", name: "书店", referenceUrl: "/storage/scene.png" })
  ], storyboards: [shot("s1", { characters: ["林初"] })] };
  const automatic = buildAssetGraph(workflow as Parameters<typeof buildAssetGraph>[0]);
  assert.deepEqual(automatic.edges.map(edge => edge.source), ["reference:role-c1", "reference:scene-book"]);
  const manual = buildAssetGraph({ ...workflow, storyboards: [{ ...workflow.storyboards[0], referenceMode: "manual", referenceAssetIds: ["scene-book"] }] } as Parameters<typeof buildAssetGraph>[0]);
  assert.deepEqual(manual.edges.map(edge => edge.source), ["reference:scene-book"]);
});
