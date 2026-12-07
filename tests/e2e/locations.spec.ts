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
  test(`ubicaciones muestra las estanterías y el detalle de la posición sin desbordar a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    await page.goto("/dashboard/locations?deposito=CENTRAL");
    await expect(page.getByRole("heading", { name: "Ubicaciones", exact: true })).toBeVisible();

    // Cabecera de logística y acciones del depósito (conteo abierto en CENTRAL).
    await expect(page.getByRole("navigation", { name: "Secciones de inventario" }).getByRole("link", { name: "Stock", exact: true })).toHaveAttribute("href", "/dashboard/inventory?deposito=CENTRAL");
    await expect(page.getByRole("link", { name: "Administrar depósitos" })).toHaveAttribute("href", "/dashboard/warehouses");
    await expect(page.getByRole("link", { name: "Retomar conteo" })).toHaveAttribute("href", "/dashboard/inventory/count?deposito=CENTRAL&desde=ubicaciones");

    const box = page.getByRole("button", { name: /^Posición A-01-1-1\. 0 de 20 pallets\. Libre$/ });
    await expect(page.getByRole("region", { name: "Pasillo A" })).toContainText("Estantería 01");
    await expect(box).toBeVisible();
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`ubicaciones-${width}.png`), fullPage: true });

    await box.click();
    await expect(box).toHaveAttribute("aria-pressed", "true");
    // Debajo de 900 px de contenido el detalle se abre en un diálogo; si no, va al costado.
    const detail = width < 1024 ? page.getByRole("dialog", { name: "Detalle de la posición" }) : page.getByRole("complementary", { name: "Detalle de la posición" });
    await expect(detail).toContainText("Esta posición está libre.");
    await expect(detail).toContainText("Solo el rol Depósito puede ubicar pallets.");
    await expect(detail.getByRole("button", { name: "Editar capacidad" })).toBeVisible();
    await expect(detail.getByRole("button", { name: "QR / Imprimir" })).toBeVisible();
    await expect(detail.getByRole("link", { name: "Ver stock del depósito" })).toHaveAttribute("href", "/dashboard/inventory?deposito=CENTRAL");
    await expect(detail.getByRole("link", { name: "Contar inventario de esta posición" })).toHaveAttribute("href", "/dashboard/inventory/count?deposito=CENTRAL&posicion=A-01-1-1&desde=ubicaciones");
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`ubicaciones-detalle-${width}.png`) });
    if (width < 1024) await detail.getByRole("button", { name: "Cerrar diálogo" }).click();

    // Buscar sin resultados y limpiar.
    await page.getByRole("searchbox", { name: "Buscar posición o pallet" }).fill("no-existe");
    await expect(page.getByRole("status").filter({ hasText: "0 posiciones coinciden" })).toBeAttached();
    await expect(page.getByText("No hay coincidencias")).toBeVisible();
    await page.getByRole("button", { name: "Limpiar filtros" }).click();
    await expect(box).toBeVisible();

    // Agregar posiciones: logística ve las dos pestañas.
    await page.getByRole("button", { name: "Agregar posiciones" }).click();
    const add = page.getByRole("dialog", { name: "Agregar posiciones" });
    await expect(add.getByRole("button", { name: "Varias por rango" })).toBeVisible();
    await expect(add.getByLabel("Capacidad máxima (pallets, opcional)")).toBeVisible();
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`ubicaciones-agregar-${width}.png`) });
    await add.getByRole("button", { name: "Varias por rango" }).click();
    await expect(add).toContainText("Máximo 2.000 ubicaciones por operación.");
    await add.getByRole("button", { name: "Cerrar diálogo" }).click();

    // Logística no registra movimientos: busca con la barra o escaneando.
    await expect(page.getByRole("button", { name: "Ubicar o mover pallet" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Escanear QR de un pallet o una posición" })).toBeVisible();
    // Un pallet sin posición no está en las casillas: la barra avisa dónde está.
    await page.getByRole("searchbox", { name: "Buscar posición o pallet" }).fill("pal-demo");
    const hints = page.getByRole("list", { name: "Pallets fuera de estas estanterías" });
    await expect(hints).toContainText("PAL-DEMO-001 está en Depósito central, sin posición");
    await expect(hints.getByRole("link", { name: "Ver trazabilidad del pallet PAL-DEMO-001" })).toHaveAttribute("href", "/dashboard/traceability?qr=PAL-DEMO-001&desde=ubicaciones%3ACENTRAL");
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`ubicaciones-aviso-${width}.png`) });
  });
}

test("logística llega desde Trazabilidad con el pallet ya buscado", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/locations?pallet=30000000-0000-4000-8000-000000000001");
  await expect(page.getByRole("searchbox", { name: "Buscar posición o pallet" })).toHaveValue("PAL-DEMO-001");
  await expect(page.getByRole("list", { name: "Pallets fuera de estas estanterías" })).toContainText("PAL-DEMO-001 está en Depósito central, sin posición");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("depósito llega desde Trazabilidad con el pallet y puede ubicarlo", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await login(page, "deposito@trazflow.test");
  await page.goto("/dashboard/locations?pallet=30000000-0000-4000-8000-000000000001");
  await expect(page.getByRole("heading", { name: "Ubicaciones", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Secciones de inventario" }).getByRole("link", { name: "Stock", exact: true })).toHaveCount(0);

  const move = page.getByRole("dialog", { name: "Ubicar o mover pallet" });
  await expect(move).toBeVisible();
  await expect(move).toContainText("Ubicación actual:");
  await expect(move.getByRole("link", { name: "Ver ficha e historial" })).toHaveAttribute("href", "/dashboard/traceability?qr=PAL-DEMO-001&desde=ubicaciones%3ACENTRAL");
  await expect(move).toContainText("Ubicación sugerida");
  await move.getByRole("button", { name: "Aceptar sugerencia" }).click();
  await expect(move).toContainText("Confirmar movimiento de PAL-DEMO-001");
  await expect(move.getByRole("button", { name: "Confirmar ubicación" })).toBeEnabled();
  await fitsViewport(page);
  await page.screenshot({ path: testInfo.outputPath("ubicaciones-mover-390.png") });
  await move.getByRole("button", { name: "Cerrar diálogo" }).click();

  // Desde la casilla: "Ubicar un pallet acá" deja la posición elegida; depósito no edita capacidad.
  await page.getByRole("button", { name: /^Posición A-01-1-1\./ }).click();
  const detail = page.getByRole("dialog", { name: "Detalle de la posición" });
  await expect(detail.getByRole("button", { name: "Editar capacidad" })).toHaveCount(0);
  await detail.getByRole("button", { name: "Ubicar un pallet acá" }).click();
  await expect(page.getByRole("dialog", { name: "Ubicar o mover pallet" })).toContainText("CENTRAL / A-01-1-1");

  // Agregar posiciones: depósito solo da de alta de a una, sin capacidad.
  await page.goto("/dashboard/locations");
  await page.getByRole("button", { name: "Agregar posiciones" }).click();
  const add = page.getByRole("dialog", { name: "Agregar posiciones" });
  await expect(add.getByRole("button", { name: "Crear ubicación" })).toBeVisible();
  await expect(add.getByRole("button", { name: "Varias por rango" })).toHaveCount(0);
  await expect(add.getByLabel("Capacidad máxima (pallets, opcional)")).toHaveCount(0);
});
