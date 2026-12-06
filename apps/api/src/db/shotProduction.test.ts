import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import type { ShotProductionConfirmation, ShotProductionQuote } from "@aifilm/shared";

const url = process.env.AIFILM_TEST_API_DATABASE_URL;
test("PostgreSQL canvas production uses exactly one confirmed shot, reservation and queue command", { skip: !url, timeout: 100_000 }, async t => {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(url!).hostname));
  assert.match(new URL(url!).pathname, /^\/audit_api_[a-z0-9_]+$/i);
  const db = new PrismaClient({ datasourceUrl: url });
  const { quoteShotProduction, submitShotProduction } = await import("./shotProduction.js");
  const key = crypto.randomUUID(), userId = `canvas_${key}`, projectId = `project_${key}`;
  const routeId = (type: string) => `mock-canvas-${type}-${key}`;
  const a = `shot_a_${key}`, b = `shot_b_${key}`;
  let dispatches = 0;
  const get = (id = a) => quoteShotProduction(projectId, id, userId, db);
  const submit = (c: ShotProductionConfirmation, id = a) => submitShotProduction(projectId, id, userId, c, db, async () => { dispatches++; });
  const confirm = (q: ShotProductionQuote) => {
    assert.equal(q.state, "ready");
    return { kind: q.kind, maximumCredits: q.maximumCredits, revision: q.revision };
  };
  const frozen = async () => (await db.creditAccount.findUniqueOrThrow({ where: { userId } })).frozenBalance;
  try {
    await db.user.create({ data: { id: userId, name: "canvas fixture", credit: { create: { id: `credit_${key}`, balance: 1000 } } } });
    await db.rechargeOrder.create({ data: { id: `term_${key}`, userId, kind: "membership", planName: "fixture", membershipPlanId: "fixture",
      channel: "fixture", credits: 0, amountCny: 0, status: "paid", membershipStartsAt: new Date(Date.now() - 60_000),
      membershipEndsAt: new Date(Date.now() + 86400_000), membershipDiscountPercent: 20 } });
    for (const kind of ["image", "video"] as const) {
      await db.modelProvider.create({ data: { id: routeId(kind), name: "fixture", modality: kind, models: ["fixture"], enabled: true,
        capability: kind === "video" ? { connection: { protocol: "dashscope-video", resolution: "720p" } } : {}, costHint: "",
        prices: { create: { id: `price_${routeId(kind)}`, providerName: "fixture", modality: kind, model: "fixture", unit: kind === "image" ? "image" : "video_second", unitCredits: 10 } } } });
    }
    await db.project.create({ data: { id: projectId, userId, name: "Two shots", type: "test", sourceType: "script", artStyle: "test", videoRatio: "9:16",
      status: "rendering", imageProvider: routeId("image"), imageModel: "fixture", videoProvider: routeId("video"), videoModel: "fixture", imageSize: "auto", imageQuality: "medium" } });
    await db.storyboard.createMany({ data: [a, b].map((id, i) => ({ id, projectId, episodeNo: 1, sceneNo: 1, shotNo: i + 1, duration: 12,
      shotSize: "全景", cameraAngle: "平视", cameraMovement: "固定", characters: [], scene: "书店", pictureDesc: id, dialogue: "", voiceOver: "", environmentSound: "",
      soundEffect: "", imagePrompt: "test", videoPrompt: "test", referenceAssetIds: [], status: "pending" })) });
    let initial = confirm(await get());
    await t.test("reading the member quote has no side effects; a foreign, missing or substituted shot cannot use it", async () => {
      assert.equal(initial.kind, "image"); assert.equal(initial.maximumCredits, 8);
      assert.deepEqual(confirm(await get()), initial);
      await assert.rejects(quoteShotProduction(projectId, a, "other-user", db), { status: 409 });
      await assert.rejects(get("missing"), { status: 409 });
      await assert.rejects(submit(initial, b), { status: 409 });
      await assert.rejects(submit({ ...initial, maximumCredits: 7 }), { status: 409 });
      assert.equal(await frozen(), 0); assert.equal(dispatches, 0);
    });
    await t.test("source and price changes reject the old approval without leaving a task or freeze", async () => {
      await db.storyboard.update({ where: { id: b }, data: { continuitySourceShotId: a } });
      assert.equal((await get()).state, "blocked");
      await assert.rejects(submit(initial), { status: 409 });
      await db.storyboard.update({ where: { id: b }, data: { continuitySourceShotId: null } });
      await db.storyboard.update({ where: { id: a }, data: { pictureDesc: "new description" } });
      await assert.rejects(submit(initial), { status: 409 }); initial = confirm(await get());
      await db.modelPrice.update({ where: { id: `price_${routeId("image")}` }, data: { unitCredits: 20 } });
      await assert.rejects(submit(initial), { status: 409 });
      assert.equal(await frozen(), 0); assert.equal(await db.generationTask.count({ where: { projectId } }), 0);
      initial = confirm(await get()); assert.equal(initial.maximumCredits, 16);
    });
    await t.test("parallel confirmations freeze once; uncertain results are read only, even after reconnect", async () => {
      const [first, second] = await Promise.all([submit(initial), submit(initial)]);
      assert.equal(first.id, second.id); assert.equal(first.billing?.maximumCredits, 16); assert.equal(await frozen(), 16); assert.equal(dispatches, 1);
      const task = await db.generationTask.findUniqueOrThrow({ where: { id: first.id } });
      assert.deepEqual((task.requestPayload as { queueCommand: unknown }).queueCommand, { kind: "images", options: { shotIds: [a] } });
      assert.equal((await get()).state, "waiting");
      await db.generationTask.update({ where: { id: task.id }, data: { errorReason: JSON.stringify({ kind: "media_checkpoint", metadata: { needsReconciliation: true } }) } });
      assert.equal((await get()).state, "blocked");
      assert.equal((await submit(initial)).id, first.id); assert.equal(dispatches, 1);
      const { releaseTaskCredits } = await import("../billing/taskCredits.js");
      await db.$transaction(async tx => {
        await releaseTaskCredits(tx, { taskId: task.id, userId });
        await tx.generationTask.update({ where: { id: task.id }, data: { status: "failed" } });
      });
      assert.equal((await submit(initial)).id, first.id); assert.equal(await frozen(), 0); assert.equal(dispatches, 1);
      assert.notEqual(confirm(await get()).revision, initial.revision);
    });
    await t.test("video bills adapter-normalized seconds, revalidates first frame and never includes the second shot", async () => {
      for (const id of [a, b]) await db.asset.create({ data: { id: `image_${id}`, projectId, type: "image", name: "frame",
        description: "", prompt: "", status: "succeeded", referenceUrl: `/storage/${id}.png` } });
      const q = await get(); assert.equal(q.state, "ready"); assert.equal(q.kind, "video"); assert.match(q.specification, /5 秒/); assert.equal(q.maximumCredits, 40);
      assert.equal(q.firstFrameUrl, `/storage/${a}.png`);
      await db.asset.update({ where: { id: `image_${a}` }, data: { referenceUrl: "/storage/revised.png" } });
      await assert.rejects(submit(confirm(q)), { status: 409 });
      const task = await submit(confirm(await get()));
      assert.equal(await frozen(), 40); assert.equal(task.billing?.maximumCredits, 40);
      assert.deepEqual(((await db.generationTask.findUniqueOrThrow({ where: { id: task.id } })).requestPayload as { queueCommand: unknown }).queueCommand,
        { kind: "video", shotId: a, regenerate: false });
      assert.equal((await get(b)).state, "ready"); assert.equal(dispatches, 2);
    });
  } finally {
    await db.user.deleteMany({ where: { id: userId } });
    await db.modelProvider.deleteMany({ where: { id: { in: [routeId("image"), routeId("video")] } } });
    await db.$disconnect();
  }
});
