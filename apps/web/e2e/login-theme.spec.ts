import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

for (const theme of ["light", "dark"]) {
  test(`administrator sign-in remains readable and usable in ${theme} theme`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("manjiao-theme", value), theme);
    await page.route("**/api/**", route => route.fulfill({ json: [] }));
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "后台管理系统", exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

    const contrasts = await page.locator(".cine-admin-login-card").evaluate(card => {
      const rgba = (value: string) => {
        const parts = value.match(/[\d.]+/g)?.map(Number);
        if (!parts || parts.length < 3) throw new Error(`Unsupported rendered color: ${value}`);
        return [parts[0]!, parts[1]!, parts[2]!, parts[3] ?? 1];
      };
      const blend = (front: number[], back: number[]) =>
        front.slice(0, 3).map((channel, index) => channel * front[3]! + back[index]! * (1 - front[3]!));
      const background = (node: Element) => {
        const ancestors: Element[] = [];
        for (let current: Element | null = node; current; current = current.parentElement) ancestors.unshift(current);
        return ancestors.reduce((result, current) => blend(rgba(getComputedStyle(current).backgroundColor), result), [255, 255, 255]);
      };
      const luminance = (color: number[]) => {
        const rgb = color.map(channel => {
          const value = channel / 255;
          return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        });
        return .2126 * rgb[0]! + .7152 * rgb[1]! + .0722 * rgb[2]!;
      };
      const measure = (node: Element, pseudo?: string) => {
        const surface = background(node);
        const foreground = blend(rgba(getComputedStyle(node, pseudo).color), surface);
        const a = luminance(foreground), b = luminance(surface);
        return {
          name: pseudo ? `${node.getAttribute("name")} placeholder` : node.textContent?.trim() || node.className,
          ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05),
        };
      };
      const text = [...card.querySelectorAll(".cine-auth-field > span, .cine-form-options label span, .cine-form-options button, .cine-submit-button, .cine-admin-back")].map(node => measure(node));
      const placeholders = [...card.querySelectorAll("input[placeholder]")].map(node => measure(node, "::placeholder"));
      const brand = measure(card.querySelector(".cine-logo-text")!);
      return { text, placeholders, brand };
    });
    expect(contrasts.text.length).toBeGreaterThanOrEqual(7);
    expect(contrasts.placeholders).toHaveLength(3);
    for (const item of [...contrasts.text, ...contrasts.placeholders]) {
      expect(item.ratio, `${theme}: ${item.name}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrasts.brand.ratio, `${theme}: brand visibility`).toBeGreaterThanOrEqual(3);

    await page.getByLabel("密码", { exact: true }).fill("Local-theme-fixture");
    await page.getByRole("button", { name: "显示密码", exact: true }).click();
    await expect(page.getByLabel("密码", { exact: true })).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "隐藏密码", exact: true }).click();
    await expect(page.getByLabel("密码", { exact: true })).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "忘记密码?", exact: true }).click();
    await expect(page.getByText("管理员账号请由其他有权限的管理员通过后台重置密码。", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "返回漫角创作平台" })).toHaveAttribute("href", "/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
    if (process.env.PLAYWRIGHT_SCREENSHOT_DIR) {
      await mkdir(process.env.PLAYWRIGHT_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: join(process.env.PLAYWRIGHT_SCREENSHOT_DIR, `admin-sign-in-${theme}-${info.project.name}.png`), fullPage: true });
    }
  });
}
