import { expect, test, type Page } from "@playwright/test";

test.setTimeout(180_000);

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("logistica@trazflow.test");
  await page.getByLabel("Contraseña").fill("test1234");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Centro de control", exact: true })).toBeVisible({ timeout: 60_000 });
}

async function fitsViewport(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.beforeEach(async ({ request }) => {
  await request.post("http://127.0.0.1:54329/test/reset");
});

for (const width of [320, 390, 768, 1280]) {
  test(`stock muestra los depósitos y el detalle de cada uno sin desbordar a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    await page.goto("/dashboard/inventory");
    await expect(page.getByRole("heading", { name: "Stock", exact: true })).toBeVisible();

    // Tarjeta del depósito: pallet asociado a una orden (cuenta como stock), ocupación y conteo abierto.
    const card = page.getByRole("button", { name: /^Depósito central: 1 pallet, 1 lote, ocupación 0%, conteo en curso$/ });
    await expect(card).toBeVisible();
    await expect(card).toContainText("posición usada");
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`stock-${width}.png`), fullPage: true });

    await card.click();
    const modal = page.getByRole("dialog", { name: "Depósito central" });
    await expect(modal).toBeVisible();
    await expect(page).toHaveURL(/deposito=CENTRAL/);
    await expect(modal.getByRole("link", { name: "Ver mapa de ubicaciones" })).toHaveAttribute("href", "/dashboard/locations?deposito=CENTRAL");
    await expect(modal.getByRole("link", { name: "Retomar conteo" })).toHaveAttribute("href", "/dashboard/inventory/count?deposito=CENTRAL&desde=stock");
    await expect(modal.getByRole("link", { name: "Importar desde Excel" })).toHaveAttribute("href", "/dashboard/inventory/import");
    await expect(modal.getByRole("link", { name: /^Ver trazabilidad del pallet PAL-DEMO-001/ })).toHaveAttribute("href", "/dashboard/traceability?qr=PAL-DEMO-001&desde=stock%3ACENTRAL");
    await expect(modal).toContainText("Total:");

    // Buscar dentro del depósito sin resultados y volver.
    await modal.getByRole("searchbox", { name: "Buscar en este depósito" }).fill("no-existe");
    await expect(modal).toContainText("No hay pallets que coincidan");
    await modal.getByRole("searchbox", { name: "Buscar en este depósito" }).fill("lote-demo");
    await expect(modal.getByRole("link", { name: /^Ver trazabilidad del pallet PAL-DEMO-001/ })).toBeVisible();

    // El menú ⋯ del pallet se abre dentro del modal.
    await modal.getByRole("button", { name: /Acciones/ }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`stock-modal-${width}.png`) });
  });
}

test("el buscador general llega con la búsqueda de Alertas y encuentra en todos los depósitos", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await login(page);
  await page.goto("/dashboard/inventory?search=SKU-DEMO");
  await expect(page.getByRole("searchbox", { name: "Buscar en todos los depósitos" })).toHaveValue("SKU-DEMO");
  await expect(page.getByRole("status").filter({ hasText: "1 pallet coincide" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Ver trazabilidad del pallet PAL-DEMO-001/ })).toContainText("Depósito central");
  await page.getByRole("searchbox", { name: "Buscar en todos los depósitos" }).fill("");
  await expect(page).not.toHaveURL(/search=/);
  await expect(page.getByRole("button", { name: /^Depósito central:/ })).toBeVisible();
});
