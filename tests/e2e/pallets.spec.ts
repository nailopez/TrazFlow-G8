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
  test(`pallets muestra cabecera, filtros y tabla sin desbordar a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    await page.goto("/dashboard/pallets");
    await expect(page.getByRole("heading", { name: "Pallets", exact: true })).toBeVisible();

    // Con ERP (el fixture usa el mock): queda solo el renglón de sincronización, sin la tabla de saldos ni el aviso.
    await expect(page.getByRole("heading", { name: "Integración ERP", exact: true })).toBeVisible();
    await expect(page.getByRole("table", { name: "Stock según ERP" })).toHaveCount(0);
    await expect(page.getByText(/Heredado de saldo ERP" son de antes/)).toHaveCount(0);

    // La fila: código con link a la ficha, último movimiento y menú de acciones.
    const table = page.getByRole("table", { name: "Pallets registrados", exact: true });
    await expect(table).toBeVisible();
    await expect(table.getByRole("link", { name: "PAL-DEMO-001", exact: true })).toHaveAttribute("href", "/dashboard/traceability?qr=PAL-DEMO-001&desde=pallets");
    await expect(table.locator("time")).toHaveAttribute("title", "26/10/2026, 12:30");
    await expect(page.getByRole("status").filter({ hasText: "1 de 1 pallets" })).toBeVisible();
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`pallets-${width}.png`), fullPage: true });

    // "Más acciones" agrupa las acciones que no son el alta.
    await page.getByRole("button", { name: "Más acciones", exact: true }).click();
    const menu = page.getByRole("menu", { name: "Más acciones" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveText(["Código físico del cliente", "Reingresar pallet", "Armar pallet mixto"]);
    await expect(menu.getByRole("menuitem", { name: "Armar pallet mixto" })).toHaveAttribute("href", "/dashboard/pallets/armar?desde=pallets");
    const bounds = await menu.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await menu.getByRole("menuitem", { name: "Reingresar pallet" }).click();
    const dialog = page.getByRole("dialog", { name: "Reingresar pallet a depósito" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("QR del pallet")).toHaveValue("");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.getByRole("button", { name: "Más acciones", exact: true }).click();
    await page.getByRole("menuitem", { name: "Código físico del cliente" }).click();
    await expect(page.getByRole("dialog", { name: "Código físico del cliente" })).toBeVisible();
    await page.keyboard.press("Escape");
    await fitsViewport(page);
  });
}

test("los filtros de pallets: búsqueda, estado y ?status= desde Trazabilidad", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  await page.goto("/dashboard/pallets");
  const search = page.getByRole("searchbox", { name: "Buscar", exact: true });
  await search.fill("lote-demo");
  await expect(page.getByRole("table", { name: "Pallets registrados", exact: true })).toBeVisible();
  await search.fill("no-existe");
  await expect(page.getByText("Sin resultados para estos filtros")).toBeVisible();
  await page.getByRole("button", { name: "Limpiar filtros" }).first().click();
  await expect(search).toHaveValue("");

  // No hay segmentado de estados: el estado se elige en Filtros.
  await expect(page.getByRole("group", { name: /Pallets por estado/ })).toHaveCount(0);
  const filters = page.getByRole("search", { name: "Filtros de pallets" });
  await filters.getByRole("button", { name: /^Filtros/ }).click();
  await filters.getByLabel("Estado").selectOption("in_warehouse");
  await expect(filters.getByRole("button", { name: "Filtros · 1" })).toBeVisible();
  await expect(page.getByText("Sin resultados para estos filtros")).toBeVisible();
  await filters.getByLabel("Estado").selectOption("");
  await expect(page.getByRole("table", { name: "Pallets registrados", exact: true })).toBeVisible();

  // Imprimir la selección.
  await page.getByRole("checkbox", { name: "Seleccionar pallet PAL-DEMO-001" }).check();
  await expect(page.getByRole("link", { name: "Imprimir selección (1)" }))
    .toHaveAttribute("href", "/dashboard/pallets/print?ids=30000000-0000-4000-8000-000000000001&desde=pallets");

  // Trazabilidad sin código redirige con ?status= y el listado llega filtrado.
  await page.goto("/dashboard/traceability?status=in_transit");
  await expect(page).toHaveURL(/\/dashboard\/pallets\?status=in_transit$/);
  const filtered = page.getByRole("search", { name: "Filtros de pallets" });
  await expect(filtered.getByRole("button", { name: "Filtros · 1" })).toHaveAttribute("aria-expanded", "true");
  await expect(filtered.getByLabel("Estado")).toHaveValue("in_transit");
});

test("cada pantalla que se abre desde Pallets vuelve a su origen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);

  // Ficha del pallet desde Pallets, y de ahí a imprimir y de vuelta a la ficha.
  await page.goto("/dashboard/pallets");
  await page.getByRole("table", { name: "Pallets registrados", exact: true }).getByRole("link", { name: "PAL-DEMO-001", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Trazabilidad de pallet", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Volver a Pallets" })).toHaveAttribute("href", "/dashboard/pallets");
  await page.getByRole("link", { name: "Imprimir etiqueta" }).click();
  await expect(page.getByRole("heading", { name: "Imprimir etiquetas", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Volver a la ficha de PAL-DEMO-001" }))
    .toHaveAttribute("href", "/dashboard/traceability?qr=PAL-DEMO-001");

  // Desde Stock e Inmovilizada, la ficha vuelve ahí.
  await page.goto("/dashboard/traceability?qr=PAL-DEMO-001&desde=stock%3ACENTRAL");
  await expect(page.getByRole("link", { name: "Volver a Stock" })).toHaveAttribute("href", "/dashboard/inventory?deposito=CENTRAL");
  await page.goto("/dashboard/traceability?qr=PAL-DEMO-001&desde=inmovilizada");
  await expect(page.getByRole("link", { name: "Volver a Mercadería inmovilizada" })).toHaveAttribute("href", "/dashboard/stagnant");

  // Armar pallet mixto desde Más acciones.
  await page.goto("/dashboard/pallets");
  await page.getByRole("button", { name: "Más acciones", exact: true }).click();
  await page.getByRole("menuitem", { name: "Armar pallet mixto" }).click();
  await expect(page.getByRole("heading", { name: "Armar pallet", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Volver a Pallets" }).click();
  await expect(page.getByRole("heading", { name: "Pallets", exact: true })).toBeVisible();

  // Etiquetas de una orden: vuelven a la orden.
  await page.goto("/dashboard/pallets/print?ids=30000000-0000-4000-8000-000000000001&desde=orden%3A30000000-0000-4000-8000-000000000001");
  await expect(page.getByRole("link", { name: "Volver a la orden" }))
    .toHaveAttribute("href", "/dashboard/orders/30000000-0000-4000-8000-000000000001");
});
