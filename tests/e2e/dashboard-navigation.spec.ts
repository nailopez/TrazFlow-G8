import { expect, test } from "@playwright/test";

test.setTimeout(180_000);
test.use({ actionTimeout: 20_000 });

for (const width of [375, 768, 1280]) {
  test(`áreas y cuenta unificada a ${width}px`, async ({ page, request }, testInfo) => {
    await request.post("http://127.0.0.1:54329/test/reset");
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    await page.getByLabel("Email").fill("logistica@trazflow.test");
    await page.getByLabel("Contraseña").fill("test1234");
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Centro de control" })).toBeVisible({ timeout: 60_000 });
    if (width < 1024) await page.getByRole("button", { name: "Menú", exact: true }).click();
    const mainNav = page.getByRole("navigation", { name: "Navegación principal" });
    await expect(mainNav.getByRole("link")).toHaveCount(5);
    await page.screenshot({ path: testInfo.outputPath(`drawer-${width}.png`), animations: "disabled" });
    await mainNav.getByRole("link", { name: /^Inventario/ }).click();
    const inventory = page.getByRole("navigation", { name: "Secciones de inventario" });
    await expect(inventory.getByRole("link")).toHaveCount(4);
    await inventory.getByRole("link", { name: "Lotes", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/lots$/);
    await expect(inventory.getByRole("link", { name: "Lotes", exact: true })).toHaveAttribute("aria-current", "page");
    await page.goBack();
    await expect(inventory.getByRole("link", { name: "Stock", exact: true })).toHaveAttribute("aria-current", "page");
    await page.goto("/dashboard/inventory?deposito=CENTRAL");
    // FRONT opens the warehouse detail as a modal; use its contextual exit.
    await page.getByRole("dialog").getByRole("link", { name: "Ver mapa de ubicaciones" }).click();
    await expect(page).toHaveURL(/\/dashboard\/locations\?deposito=CENTRAL$/);
    await expect(page.getByRole("heading", { name: "Ubicaciones", exact: true })).toBeVisible();
    await expect(inventory.getByRole("link", { name: "Stock", exact: true })).toHaveAttribute("href", "/dashboard/inventory?deposito=CENTRAL");
    await page.screenshot({ path: testInfo.outputPath(`inventory-${width}.png`), fullPage: true, animations: "disabled" });
    if (width < 1024) await page.getByRole("button", { name: "Menú", exact: true }).click();
    await page.getByRole("link", { name: "Mi cuenta", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Plan y pagos", exact: true })).toBeVisible();
    const account = page.getByRole("navigation", { name: "Secciones de mi cuenta" });
    await account.getByRole("link", { name: "Seguridad personal" }).click();
    await expect(page.getByRole("heading", { name: "Seguridad personal", exact: true })).toBeVisible();
    await expect(account.getByRole("link", { name: "Seguridad personal" })).toHaveAttribute("aria-current", "page");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`account-security-${width}.png`), fullPage: true, animations: "disabled" });
    if (width < 1024) {
      await page.setViewportSize({ width: 667, height: 375 });
      await page.getByRole("button", { name: "Menú", exact: true }).click();
      await page.getByRole("link", { name: "Mi cuenta", exact: true }).scrollIntoViewIfNeeded();
      await expect(page.getByRole("link", { name: "Mi cuenta", exact: true })).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Menú", exact: true })).toBeFocused();
    }
  });
}

for (const [email, heading, links] of [
  ["deposito@trazflow.test", "Confirmar despacho", 2],
  ["chofer@trazflow.test", "Mis entregas", 1],
] as const) {
  test(`navegación según rol: ${email}`, async ({ page, request }) => {
    await request.post("http://127.0.0.1:54329/test/reset");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Contraseña").fill("test1234");
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible({ timeout: 60_000 });
    const nav = page.getByRole("navigation", { name: "Navegación principal" });
    await expect(nav.getByRole("link")).toHaveCount(links);
    if (links === 2) {
      await nav.getByRole("link", { name: /^Inventario/ }).click();
      const inventory = page.getByRole("navigation", { name: "Secciones de inventario" });
      await expect(inventory.getByRole("link")).toHaveCount(3);
      await inventory.getByRole("link", { name: "Conteo de inventario" }).click();
      await expect(page.getByRole("heading", { name: "Conteo de inventario", exact: true })).toBeVisible();
    }
    await page.getByRole("link", { name: "Mi cuenta", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/security$/);
    await expect(page.getByRole("heading", { name: "Seguridad personal", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Plan y pagos", exact: true })).toHaveCount(0);
  });
}
