import { expect, test, type Page } from "@playwright/test";

test.setTimeout(180_000);

async function login(page: Page, email = "logistica@trazflow.test") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill("test1234");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  const heading = email === "deposito@trazflow.test" ? "Confirmar despacho" : "Centro de control";
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible({ timeout: 60_000 });
}

async function fitsViewport(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.beforeEach(async ({ request }) => {
  await request.post("http://127.0.0.1:54329/test/reset");
});

for (const width of [320, 390, 768, 1280]) {
  test(`conteo muestra el depósito, los conteos anteriores y la sesión sin desbordar a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    // Llega desde Ubicaciones con el depósito: "Volver" lleva de vuelta y el conteo abierto se retoma solo.
    await page.goto("/dashboard/inventory/count?deposito=CENTRAL&desde=ubicaciones");
    await expect(page.getByRole("heading", { name: "Conteo de inventario", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Volver a Ubicaciones" })).toHaveAttribute("href", "/dashboard/locations?deposito=CENTRAL");
    const scope = page.getByRole("region", { name: "Alcance del conteo" });
    await expect(scope).toContainText("CENTRAL · Depósito central");
    const status = page.getByRole("region", { name: "Estado del conteo" });
    await expect(status).toContainText("0 de 1");
    await expect(scope).toContainText("Conteo abierto");
    const list = page.getByRole("region", { name: "Pallets del conteo" });
    await expect(list).toContainText("PAL-DEMO-001");
    await expect(list).toContainText(/Pendiente/);
    await expect(page.getByLabel("Código del pallet")).toBeVisible();
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`conteo-sesion-${width}.png`), fullPage: true });

    // Filtro: sin diferencias.
    await page.getByRole("button", { name: /^Diferencias/ }).click();
    await expect(list).toContainText("Sin diferencias");
    await page.getByRole("button", { name: /^Todos/ }).click();

    // Cerrar pide confirmación; se puede cancelar.
    await page.getByRole("button", { name: "Cerrar conteo" }).click();
    const confirm = page.getByRole("dialog", { name: "Cerrar conteo" });
    await expect(confirm).toContainText("Todavía hay 1 pallet sin escanear");
    await fitsViewport(page);
    await confirm.getByRole("button", { name: "Cancelar" }).click();

    // "Cambiar" vuelve a la lista de conteos de este depósito (el conteo sigue abierto).
    await scope.getByRole("button", { name: "Cambiar", exact: true }).click();
    const history = page.getByRole("region", { name: "Conteos anteriores de este depósito" });
    await expect(history.getByRole("button", { name: /^Retomar conteo de CENTRAL/ })).toBeVisible();
    await expect(history.getByRole("button", { name: /^Ver conteo de CENTRAL/ })).toBeVisible();
    await expect(history).toContainText("2 diferencias");
    await expect(history).toContainText("Abierto");
    await expect(page.getByLabel("Posición (opcional)")).toBeVisible();
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`conteo-lista-${width}.png`), fullPage: true });

    // "Cambiar" deja elegir otro depósito.
    await scope.getByRole("button", { name: "Cambiar", exact: true }).click();
    await expect(page.getByLabel("Depósito", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Conteos recientes" })).toBeVisible();
  });
}

test("menú: logística entra al conteo desde Stock o Ubicaciones; depósito conserva el ítem", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/inventory/count?deposito=CENTRAL&desde=stock");
  await expect(page.getByRole("link", { name: "Volver a Stock" })).toHaveAttribute("href", "/dashboard/inventory?deposito=CENTRAL");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Conteo de inventario" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: /^Inventario/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Secciones de inventario" }).getByRole("link", { name: "Stock", exact: true })).toHaveAttribute("aria-current", "page");

  await page.context().clearCookies();
  await login(page, "deposito@trazflow.test");
  await page.goto("/dashboard/inventory/count?desde=stock");
  // Depósito no tiene Stock: no hay "Volver a Stock".
  await expect(page.getByRole("link", { name: "Volver a Stock" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Secciones de inventario" }).getByRole("link", { name: "Conteo de inventario" })).toHaveAttribute("aria-current", "page");
});
