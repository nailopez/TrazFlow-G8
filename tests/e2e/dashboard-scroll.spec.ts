import { expect, test } from "@playwright/test";

test.setTimeout(120_000);

for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 720 }, { width: 1440, height: 500 }]) {
  test(`dashboard tiene un solo scroll y termina con el contenido a ${viewport.width}x${viewport.height}`, async ({ page, request }, testInfo) => {
    await request.post("http://127.0.0.1:54329/test/reset");
    await page.setViewportSize(viewport);
    await page.goto("/login");
    await page.getByLabel("Email").fill("logistica@trazflow.test");
    await page.getByLabel("Contraseña").fill("test1234");
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Cobertura de stock por distribuidora", exact: true })).toBeVisible({ timeout: 60_000 });

    const metrics = await page.locator("#main-content").evaluate((main) => {
      const panel = main.parentElement!;
      const root = document.scrollingElement!;
      return {
        panelOverflow: getComputedStyle(panel).overflowY,
        documentScrolls: root.scrollHeight > window.innerHeight,
        extraSpace: root.scrollHeight - (main.getBoundingClientRect().bottom + window.scrollY),
      };
    });
    expect(metrics.panelOverflow).toBe("visible");
    expect(metrics.documentScrolls).toBe(true);
    expect(metrics.extraSpace).toBeLessThanOrEqual(2);

    await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
    await expect.poll(() => page.locator("#main-content").evaluate((main) => Math.abs(main.getBoundingClientRect().bottom - window.innerHeight))).toBeLessThanOrEqual(2);
    if (viewport.width >= 1024) {
      await expect.poll(() => page.locator("aside").evaluate((aside) => Math.abs(aside.getBoundingClientRect().top))).toBeLessThanOrEqual(1);
      await expect(page.getByRole("link", { name: "Mi cuenta", exact: true })).toBeVisible();
    } else {
      await page.getByRole("button", { name: "Menú", exact: true }).click();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Menú", exact: true })).toBeFocused();
    }
    await page.screenshot({ path: testInfo.outputPath("dashboard-bottom.png"), animations: "disabled" });
  });
}
