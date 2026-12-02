import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { canvasSaveSchema, getProjectCanvas, saveProjectCanvas } from "./projectCanvas.js";
import { persistCharacterReferenceInput } from "./mediaPersistence.js";

test("canvas bounds reject invalid coordinates, duplicate edits and unexpected fields", () => {
  const input = { expectedRevision: 0, layout: { positions: {} }, referenceEdits: [] };
  assert.equal(canvasSaveSchema.safeParse(input).success, true);
  assert.equal(canvasSaveSchema.safeParse({ ...input, layout: { positions: { a: { x: Infinity, y: 1 } } } }).success, false);
  assert.equal(canvasSaveSchema.safeParse({ ...input, layout: { positions: {}, viewport: { x: 0, y: 0, zoom: 0 } } }).success, false);
  assert.equal(canvasSaveSchema.safeParse({ ...input, ownerId: "foreign" }).success, false);
  const edit = { shotId: "shot", expectedReferenceAssetIds: [], referenceAssetIds: ["ref", "ref"], referenceMode: "manual", expectedReferenceMode: "auto" };
  assert.equal(canvasSaveSchema.safeParse({ ...input, referenceEdits: [edit] }).success, false);
  assert.equal(canvasSaveSchema.safeParse({ ...input, referenceEdits: [{ ...edit, referenceAssetIds: [] }, { ...edit, referenceAssetIds: [] }] }).success, false);
});

const databaseUrl = process.env.AIFILM_TEST_API_DATABASE_URL;
test("PostgreSQL canvas editing preserves ownership, concurrency and media lineage", { skip: !databaseUrl, timeout: 60_000 }, async t => {
  const url = new URL(databaseUrl!);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.match(url.pathname, /^\/audit_api_[a-z0-9_]+$/i);
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const userId = `canvas_user_${crypto.randomUUID()}`, projectId = `canvas_${crypto.randomUUID()}`;
  const shotId = `${projectId}_s1`, childId = `${projectId}_s2`, refId = `${projectId}_role`;
  const historyId = `${refId}_history_${crypto.randomUUID()}`;
  const empty = { expectedRevision: 0, layout: { positions: {} }, referenceEdits: [] };
  try {
    await db.user.create({ data: { id: userId, name: "Canvas fixture" } });
    for (const id of [projectId, `${projectId}_other`]) await db.project.create({ data: { id, userId, name: "Canvas", type: "test", sourceType: "script", artStyle: "test", videoRatio: "16:9", status: "rendering" } });
    for (const [index, id] of [shotId, childId].entries()) await db.storyboard.create({ data: {
      id, projectId, episodeNo: 1, sceneNo: 1, shotNo: index + 1, duration: 5, shotSize: "", cameraAngle: "",
      cameraMovement: "", characters: [], scene: "", pictureDesc: "", dialogue: "", voiceOver: "",
      environmentSound: "", soundEffect: "", imagePrompt: "", videoPrompt: "", status: "succeeded",
      referenceAssetIds: index ? [] : ["legacy-missing"], referenceMode: "manual", continuitySourceShotId: index ? shotId : null,
      firstFrameAssetId: index ? `tailframe_${shotId}` : null, lastFrameAssetId: index ? null : `tailframe_${shotId}`
    } });
    for (const [id, type, owner] of [[refId, "role", projectId], [historyId, "role", projectId],
      [`${refId}_other`, "scene", `${projectId}_other`], [`image_${shotId}`, "image", projectId],
      [`video_${shotId}`, "video", projectId], [`tailframe_${shotId}`, "image", projectId], [`image_${childId}`, "image", projectId]]) {
      await db.asset.create({ data: { id, projectId: owner, type, name: id, description: "", prompt: "", referenceUrl: "/storage/canvas-fixture.png", status: "succeeded" } });
    }
    await t.test("foreign reads and writes are rejected without creating state", async () => {
      await assert.rejects(getProjectCanvas(projectId, "foreign", db), { status: 404 });
      await assert.rejects(saveProjectCanvas(projectId, "foreign", empty, db));
      assert.equal(await db.projectCanvas.count({ where: { projectId } }), 0);
      assert.equal((await getProjectCanvas(projectId, userId, db)).revision, 0);
    });
    await t.test("concurrent revision-zero saves accept exactly one", async () => {
      const results = await Promise.allSettled([saveProjectCanvas(projectId, userId, empty, db), saveProjectCanvas(projectId, userId, empty, db)]);
      assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
      assert.equal((results.find(result => result.status === "rejected") as PromiseRejectedResult).reason.status, 409);
    });
    const edit = { shotId, expectedReferenceAssetIds: ["legacy-missing"], referenceAssetIds: ["legacy-missing", refId], expectedReferenceMode: "manual", referenceMode: "manual" };
    await t.test("invalid references and unknown nodes roll back the entire save", async () => {
      for (const id of [`${refId}_other`, historyId, `image_${shotId}`, "unknown"]) {
        await assert.rejects(saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 1, referenceEdits: [{ ...edit, referenceAssetIds: [id] }] }, db));
      }
      await assert.rejects(saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 1, layout: { positions: { "shot:foreign": { x: 1, y: 2 } } } }, db));
      assert.equal((await getProjectCanvas(projectId, userId, db)).revision, 1);
      assert.ok(await db.asset.findUnique({ where: { id: `image_${shotId}` } }));
    });
    await t.test("active media permits layout changes but blocks reference edits", async () => {
      const taskId = `${projectId}_task`;
      await db.generationTask.create({ data: { id: taskId, userId, projectId, projectName: "Canvas", type: "image", title: "fixture", provider: "mock", model: "mock", estimatedCredits: 1, status: "pending" } });
      await assert.rejects(saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 1, referenceEdits: [edit] }, db), /仍有生成任务/);
      const saved = await saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 1, layout: { positions: { [`shot:${shotId}`]: { x: 430, y: -30 } } } }, db);
      assert.equal(saved.revision, 2);
      await db.generationTask.delete({ where: { id: taskId } });
    });
    await t.test("no-op references preserve current outputs", async () => {
      await saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 2, referenceEdits: [{ ...edit, referenceAssetIds: edit.expectedReferenceAssetIds }] }, db);
      assert.ok(await db.asset.findUnique({ where: { id: `image_${shotId}` } }));
    });
    await t.test("reference changes archive outputs and continuity descendants atomically", async () => {
      const result = await saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 3, referenceEdits: [edit],
        layout: { positions: { [`output:image_${shotId}`]: { x: 700, y: 0 }, "reference:legacy-missing": { x: 0, y: 0 } } } }, db);
      assert.equal(result.revision, 4);
      assert.equal(result.layout.positions[`output:image_${shotId}`], undefined);
      assert.deepEqual((await db.storyboard.findUniqueOrThrow({ where: { id: shotId } })).referenceAssetIds, ["legacy-missing", refId]);
      assert.equal((await db.storyboard.findUniqueOrThrow({ where: { id: shotId } })).referenceMode, "manual");
      for (const id of [`image_${shotId}`, `video_${shotId}`, `tailframe_${shotId}`, `image_${childId}`]) {
        assert.equal(await db.asset.findUnique({ where: { id } }), null);
        assert.equal(await db.asset.count({ where: { id: { startsWith: `${id}_history_` }, referenceUrl: "/storage/canvas-fixture.png" } }), 1);
      }
      assert.equal((await db.storyboard.findUniqueOrThrow({ where: { id: childId } })).continuitySourceShotId, null);
      assert.equal(await db.creditTransaction.count({ where: { userId } }), 0);
    });
    await t.test("stale reference snapshot fails even with the latest layout revision", async () => {
      await assert.rejects(saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 4, referenceEdits: [edit] }, db), { status: 409 });
      assert.equal((await getProjectCanvas(projectId, userId, db)).revision, 4);
    });
    await t.test("removing a missing reference removes its old saved position", async () => {
      const result = await saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 4,
        layout: (await getProjectCanvas(projectId, userId, db)).layout,
        referenceEdits: [{ ...edit, expectedReferenceAssetIds: ["legacy-missing", refId], referenceAssetIds: [refId] }] }, db);
      assert.equal(result.layout.positions["reference:legacy-missing"], undefined);
    });
    await t.test("new character references never overwrite a manual canvas selection", async () => {
      const characterId = `${projectId}_character`;
      await db.character.create({ data: { id: characterId, projectId, name: "甲", identity: "主角", appearance: "", costume: "", personality: "", prompt: "", negativePrompt: "" } });
      await db.storyboard.update({ where: { id: shotId }, data: { characters: ["甲"] } });
      await db.storyboard.update({ where: { id: childId }, data: { characters: ["甲"], referenceMode: "auto" } });
      const added = await persistCharacterReferenceInput(projectId, characterId, userId, { referenceUrl: "/storage/new-reference.png" }, db);
      assert.deepEqual((await db.storyboard.findUniqueOrThrow({ where: { id: shotId } })).referenceAssetIds, [refId]);
      assert.deepEqual((await db.storyboard.findUniqueOrThrow({ where: { id: childId } })).referenceAssetIds, [added.id]);
      await assert.rejects(saveProjectCanvas(projectId, userId, { ...empty, expectedRevision: 5,
        referenceEdits: [{ ...edit, expectedReferenceAssetIds: [refId], referenceAssetIds: [], expectedReferenceMode: "auto" }] }, db), { status: 409 });
    });
  } finally { await db.user.deleteMany({ where: { id: userId } }); await db.$disconnect(); }
});
