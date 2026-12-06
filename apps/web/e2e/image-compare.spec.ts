import { expect, test, type Page } from "@playwright/test";

// UI fixtures prove viewing/editing/reconciliation, not image quality or paid generation.
async function setup(page: Page, dark: boolean, withShots = false, canvasMode: "readonly" | "save" | "conflict" | "unknown" | "read-failure" = "readonly") {
  const project = { id: "compare-fixture", name: "图片对比", type: "漫剧", intro: "", sourceType: "script",
    artStyle: "国漫", videoRatio: "16:9", status: "draft", episodes: 1, storyboards: withShots ? 13 : 0, characters: 1,
    imageAssets: 2, videoClips: 0, creditsSpent: 0, updatedAt: "2026-12-01T00:00:00Z" };
  const writes: string[] = [];
  let canvas = { projectId: project.id, revision: 0, layout: { positions: {} } };
  const references = new Map<string, string[]>();
  let failRead = canvasMode === "read-failure";
  await page.exposeFunction("recoverCanvasFixture", () => { failRead = false; });
  await page.addInitScript(dark => {
    localStorage.setItem("aifilm_auth_token", "image-compare-fixture");
    localStorage.setItem("manjiao-theme", dark ? "dark" : "light");
  }, dark);
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, "");
    if (path.endsWith("/canvas") && route.request().method() === "GET") {
      if (failRead) return route.fulfill({ status: 503, json: { message: "画布读取失败" } });
      return route.fulfill({ json: canvas });
    }
    if (!["GET", "HEAD"].includes(route.request().method())) {
      writes.push(path);
      if (path.endsWith("/canvas") && canvasMode !== "readonly") {
        if (canvasMode === "conflict") return route.fulfill({ status: 409, json: { message: "画布已在其他页面更新。当前草稿已保留。" } });
        if (canvasMode === "unknown") return route.abort("failed");
        const body = route.request().postDataJSON();
        canvas = { ...canvas, revision: canvas.revision + 1, layout: body.layout };
        for (const edit of body.referenceEdits) references.set(edit.shotId, edit.referenceAssetIds);
        return route.fulfill({ json: canvas });
      }
      return route.fulfill({ status: 409, json: { message: "图片对比不应写入数据" } });
    }
    if (path.endsWith("/workflow")) return route.fulfill({ json: {
      project, characters: [{ id: "character-0", projectId: project.id, name: "林初", identity: "书店店主",
        appearance: "黑发", costume: "青色外套", personality: "温和", voice: "", visualPrompt: "林初" }],
      assets: [
        { id: "role_character-0", projectId: project.id, relatedCharacterId: "character-0", type: "role",
          name: "当前身份板", description: "", prompt: "", status: "succeeded", referenceUrl: "/media/cineart-home/desert_poster.jpg" },
        { id: "history-0", projectId: project.id, relatedCharacterId: "character-0", type: "role",
          name: "上一版身份板", isHistorical: true, description: "", prompt: "", status: "succeeded", referenceUrl: "/media/cineart-home/desert_poster.jpg" }
      ], storyboards: withShots ? Array.from({ length: 13 }, (_, index) => ({
        id: `shot-${index}`, projectId: project.id, episodeNo: 1, sceneNo: 1, shotNo: index + 1, duration: 5,
        shotSize: "medium", cameraAngle: "eye-level", cameraMovement: "static", characters: ["林初"],
        scene: "书店", pictureDesc: `林初翻开书，第 ${index + 1} 个镜头`, dialogue: "", voiceOver: "",
        environmentSound: "", soundEffect: "", imagePrompt: "", videoPrompt: "", status: "pending",
        referenceAssetIds: references.get(`shot-${index}`) ?? ["role_character-0", "history-0", "missing-reference"],
        ...(references.has(`shot-${index}`) ? { referenceMode: "manual" } : {})
      })) : [], tasks: [], qualityReports: [], feedbacks: []
    } });
    const values: Record<string, unknown> = {
      "/auth/me": { user: { id: "author", name: "创作者", role: "user", status: "active" } },
      "/workbench/summary": { userName: "创作者", projects: 1, storyboards: 0, runningTasks: 0, credits: 100, recentProjects: [project], recentTasks: [], announcements: [] },
      "/projects": [project], "/tasks": [], "/credits/account": { balance: 100, frozenBalance: 0 }
    };
    return route.fulfill({ json: values[path] ?? [] });
  });
  await page.goto(`/#/project/${project.id}`);
  await page.getByRole("navigation", { name: "项目生产阶段" }).getByRole("button", { name: /资产/ }).click();
  return writes;
}

for (const dark of [false, true]) test(`image comparison is keyboard accessible and never mutates assets (${dark ? "dark" : "light"})`, async ({ page }) => {
  const writes = await setup(page, dark);
  const trigger = page.getByRole("button", { name: "图片对比", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "图片对比", exact: true });
  await expect(dialog.getByRole("img")).toHaveCount(2);
  await expect(dialog.getByRole("button", { name: "并排", exact: true })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "滑动", exact: true }).click();
  const slider = dialog.getByRole("slider", { name: "图片分割位置" });
  await slider.focus();
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("51");
  await dialog.getByLabel("左图", { exact: true }).selectOption("history-0");
  await expect(dialog.getByLabel("右图", { exact: true })).toHaveValue("role_character-0");
  await dialog.getByRole("button", { name: "交换左右图片" }).click();
  await expect(dialog.getByLabel("左图", { exact: true })).toHaveValue("role_character-0");
  await expect(dialog.getByLabel("右图", { exact: true })).toHaveValue("history-0");
  await dialog.getByRole("button", { name: "叠加", exact: true }).click();
  const opacity = dialog.getByRole("slider", { name: "右图不透明度" });
  await opacity.focus();
  await opacity.press("Home");
  await expect(opacity).toHaveValue("0");
  await dialog.getByRole("button", { name: "切换", exact: true }).click();
  const hold = dialog.getByRole("button", { name: "按住查看右图" });
  await hold.focus();
  await page.keyboard.down("Space");
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("img", { name: "上一版身份板 · 历史版本", exact: true })).toBeVisible();
  await page.keyboard.up("Space");
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  await expect(dialog.getByRole("img", { name: "当前身份板", exact: true })).toBeVisible();
  await hold.hover();
  await page.mouse.down();
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await hold.dispatchEvent("pointercancel");
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  await page.mouse.up();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(writes).toEqual([]);
});

for (const dark of [false, true]) test(`asset canvas paginates stored relationships and opens existing shots without writes (${dark ? "dark" : "light"})`, async ({ page }) => {
  const writes = await setup(page, dark, true);
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "素材画布", exact: true });
  const canvas = dialog.getByRole("region", { name: "素材引用关系画布" });
  await expect(canvas.getByRole("button", { name: /^镜头 / })).toHaveCount(12);
  await expect(canvas.getByRole("button", { name: "上一版身份板，角色 · 历史版本", exact: true })).toHaveCount(1);
  await expect(canvas.getByRole("button", { name: "missing-reference，素材不可用", exact: true })).toHaveCount(1);
  if (process.env.PLAYWRIGHT_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.PLAYWRIGHT_SCREENSHOT_DIR}/canvas-${dark ? "dark" : "light"}-${test.info().project.name}.png` });
  await dialog.getByRole("button", { name: "缩小画布" }).click();
  await expect(dialog.getByLabel("画布缩放比例")).toHaveText("70%");
  await dialog.getByRole("button", { name: "下一页画布" }).click();
  await expect(canvas.getByRole("button", { name: /^镜头 / })).toHaveCount(1);
  await expect(canvas.getByRole("button", { name: "镜头 1-1-13，书店", exact: true })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("searchbox", { name: "搜索镜头或参考素材" }).fill("不存在的素材");
  await expect(dialog.getByRole("status").filter({ hasText: "没有匹配的镜头" })).toBeVisible();
  await dialog.getByRole("searchbox").fill("1-1-13");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await dialog.getByRole("button", { name: "打开分镜", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "镜头表", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".wb-shot-table tr.is-active")).toContainText("林初翻开书，第 13 个镜头");
  expect(writes).toEqual([]);
});

test("canvas saves keyboard layout and exact reference edits, then restores them on reopen", async ({ page }) => {
  const writes = await setup(page, false, true, "save");
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "素材画布", exact: true });
  const shot = dialog.getByRole("button", { name: "镜头 1-1-1，书店", exact: true });
  await expect(dialog.getByRole("combobox", { name: "添加参考素材" })).toBeEnabled();
  await shot.focus();
  await shot.press("ArrowRight");
  await expect(dialog.getByRole("button", { name: "保存画布", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "移除引用：missing-reference", exact: true }).click();
  const request = page.waitForRequest(request => request.method() === "PUT" && request.url().endsWith("/canvas"));
  page.once("dialog", confirmation => confirmation.accept());
  await dialog.getByRole("button", { name: "保存画布", exact: true }).click();
  const payload = (await request).postDataJSON();
  expect(payload.referenceEdits).toEqual([{ shotId: "shot-0", expectedReferenceAssetIds: ["role_character-0", "history-0", "missing-reference"], referenceAssetIds: ["role_character-0", "history-0"], referenceMode: "manual", expectedReferenceMode: "auto" }]);
  expect(payload.layout.positions["shot:shot-0"].x).toBeGreaterThan(344);
  await expect(dialog.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "移除引用：missing-reference" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "保存画布", exact: true })).toBeDisabled();
  const position = await shot.getAttribute("style");
  expect(position).toContain(`${payload.layout.positions["shot:shot-0"].x}px`);
  await expect(dialog.getByRole("button", { name: "移除引用：上一版身份板" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "移除引用：missing-reference" })).toHaveCount(0);
  expect(writes).toEqual(["/projects/compare-fixture/canvas"]);
});

for (const mode of ["conflict", "unknown"] as const) test(`canvas ${mode} preserves draft and blocks automatic resubmission`, async ({ page }) => {
  const writes = await setup(page, true, true, mode);
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "素材画布", exact: true });
  await dialog.getByRole("button", { name: "移除引用：missing-reference" }).click();
  page.once("dialog", confirmation => confirmation.accept());
  await dialog.getByRole("button", { name: "保存画布", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "保存画布", exact: true })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "下载草稿" })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "下载草稿" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("漫角-画布草稿.json");
  page.once("dialog", confirmation => confirmation.dismiss());
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "移除引用：missing-reference" })).toHaveCount(0);
  expect(writes).toEqual(["/projects/compare-fixture/canvas"]);
  page.once("dialog", confirmation => confirmation.accept());
  await dialog.getByRole("button", { name: "重新读取", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "移除引用：missing-reference" })).toBeVisible();
});

test("canvas load failure stays read-only until explicit recovery", async ({ page }) => {
  const writes = await setup(page, false, true, "read-failure");
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "素材画布", exact: true });
  await expect(dialog.getByRole("alert")).toContainText("画布读取失败");
  await expect(dialog.getByRole("combobox", { name: "添加参考素材" })).toBeDisabled();
  await page.evaluate(() => (window as unknown as { recoverCanvasFixture: () => Promise<void> }).recoverCanvasFixture());
  await dialog.getByRole("button", { name: "重新读取" }).click();
  await expect(dialog.getByRole("combobox", { name: "添加参考素材" })).toBeEnabled();
  expect(writes).toEqual([]);
});

for (const kind of ["image", "video"] as const) test(`canvas confirms just the selected shot and re-reads ${kind} after a changed quote`, async ({ page }) => {
  const writes = await setup(page, false, true);
  const projectId = "compare-fixture", shotId = "shot-12";
  const path = `/projects/${projectId}/storyboards/${shotId}/production`;
  const approvals: unknown[] = [];
  let reads = 0;
  await page.route(`**/api${path}`, async route => {
    if (route.request().method() === "POST") {
      approvals.push(route.request().postDataJSON());
      if (approvals.length === 1) return route.fulfill({ status: 409, json: { message: "报价已变化" } });
      return route.fulfill({ json: { id: "confirmed-task", status: "pending" } });
    }
    reads++;
    return route.fulfill({ json: { state: "ready", projectId, shotId, kind, provider: "测试渠道", model: "模型 A",
      specification: kind === "video" ? "5 秒 · 720P" : "1K 方图", availableCredits: 100,
      firstFrameUrl: kind === "video" ? "/media/cineart-home/desert_poster.jpg" : undefined,
      maximumCredits: reads === 1 ? 27 : 30, revision: (reads === 1 ? "a" : "b").repeat(64) } });
  });
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "素材画布" });
  await dialog.getByRole("searchbox").fill("1-1-13");
  const production = dialog.getByRole("group", { name: "镜头 1-1-13制作" });
  await production.getByRole("button", { name: "制作这一镜" }).click();
  await expect(production).toContainText("最多 27 积分");
  await expect(production).toContainText("模型 A");
  if (kind === "video") await expect(production.getByRole("img", { name: "本次视频使用的首帧" })).toBeVisible();
  if (process.env.PLAYWRIGHT_SCREENSHOT_DIR && kind === "video") await dialog.screenshot({ path: `${process.env.PLAYWRIGHT_SCREENSHOT_DIR}/canvas-shot-quote-${test.info().project.name}.png` });
  const accept = production.getByRole("button", { name: kind === "image" ? "确认生成首帧" : "确认生成视频" });
  expect(approvals).toEqual([]);
  await accept.click();
  await expect(production).toContainText("报价已变化");
  await expect(accept).toHaveCount(0);
  await production.getByRole("button", { name: "重新报价" }).click();
  await expect(production).toContainText("最多 30 积分");
  expect(approvals).toHaveLength(1);
  await accept.click();
  await expect(production).toContainText("任务已提交");
  expect(approvals).toEqual([{ kind, revision: "a".repeat(64), maximumCredits: 27 }, { kind, revision: "b".repeat(64), maximumCredits: 30 }]);
  expect(writes).toEqual([]); // No project route writes or batch endpoints.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
});

test("canvas drops an abandoned quote and only reads after an uncertain submission", async ({ page }) => {
  const writes = await setup(page, true, true);
  let posts = 0;
  await page.route("**/api/**/storyboards/*/production", route => {
    const shotId = new URL(route.request().url()).pathname.split("/").at(-2);
    if (route.request().method() === "POST") { posts++; return route.abort("failed"); }
    return route.fulfill({ json: posts ? { projectId: "compare-fixture", shotId, state: "blocked", message: "原任务结果待核对" } :
      { state: "ready", projectId: "compare-fixture", shotId, kind: "image", provider: "测试渠道", model: "A", specification: "1K",
        availableCredits: 80, maximumCredits: 15, revision: "a".repeat(64) } });
  });
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "素材画布" });
  await dialog.getByRole("button", { name: "制作这一镜" }).click();
  await expect(dialog.getByRole("button", { name: "确认生成首帧" })).toBeVisible();
  await dialog.getByRole("searchbox").fill("1-1-13");
  await expect(dialog.getByRole("button", { name: "确认生成首帧" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "制作这一镜" }).click();
  await dialog.getByRole("button", { name: "确认生成首帧" }).click();
  await dialog.getByRole("button", { name: "核对任务状态" }).click();
  await expect(dialog).toContainText("原任务结果待核对");
  await expect(dialog.getByRole("button", { name: "确认生成首帧" })).toHaveCount(0);
  expect(posts).toBe(1); expect(writes).toEqual([]);
});

test("manual reference removal persists and adding a reference stays an explicit draft until save", async ({ page, isMobile }) => {
  const writes = await setup(page, false, true, "save");
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "素材画布", exact: true });
  for (const name of ["当前身份板", "上一版身份板", "missing-reference"]) {
    await dialog.getByRole("button", { name: `移除引用：${name}`, exact: true }).click();
  }
  page.once("dialog", confirmation => confirmation.accept());
  await dialog.getByRole("button", { name: "保存画布", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^移除引用：/ })).toHaveCount(0);
  if (isMobile) {
    await dialog.getByRole("combobox", { name: "添加参考素材" }).selectOption("role_character-0");
  } else {
    const source = await dialog.locator('.react-flow__node[data-id="reference:role_character-0"] .react-flow__handle.source').boundingBox();
    const target = await dialog.locator('.react-flow__node[data-id="shot:shot-0"] .react-flow__handle.target').boundingBox();
    expect(source).toBeTruthy(); expect(target).toBeTruthy();
    await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
    await page.mouse.down();
    await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2, { steps: 12 });
    await page.mouse.up();
  }
  await expect(dialog.getByRole("button", { name: "移除引用：当前身份板" })).toBeVisible();
  expect(writes).toHaveLength(1);
  const request = page.waitForRequest(request => request.method() === "PUT" && request.url().endsWith("/canvas"));
  page.once("dialog", confirmation => confirmation.accept());
  await dialog.getByRole("button", { name: "保存画布", exact: true }).click();
  expect((await request).postDataJSON().referenceEdits).toEqual([{ shotId: "shot-0", expectedReferenceAssetIds: [], referenceAssetIds: ["role_character-0"], expectedReferenceMode: "manual", referenceMode: "manual" }]);
  await expect(dialog.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
  expect(writes).toHaveLength(2);
});

test("canceling navigation keeps the asset canvas and unsaved reference draft", async ({ page, isMobile }) => {
  const writes = await setup(page, false, true);
  const draft = "https://example.com/unsaved-reference.png";
  if (isMobile) await page.getByRole("button", { name: "打开检查器" }).click();
  await page.locator(".wb-reference-url input").fill(draft);
  if (isMobile) await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "素材画布", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "素材画布", exact: true });
  page.once("dialog", confirmation => confirmation.dismiss());
  await dialog.getByRole("button", { name: "打开分镜", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("region", { name: "素材引用关系画布" })
    .getByRole("button", { name: "镜头 1-1-1，书店", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".wb-reference-url input")).toHaveValue(draft);
  expect(writes).toEqual([]);
});
