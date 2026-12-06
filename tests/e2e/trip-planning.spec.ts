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
  test(`planificación de viajes muestra la semana y el viaje del chofer sin desbordar a ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    await page.goto("/dashboard/trip-planning?date=2026-12-09");
    await expect(page.getByRole("heading", { name: "Planificación de viajes", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Semana del 7 al 13 de diciembre", exact: true })).toBeVisible();

    const week = page.getByRole("navigation", { name: "Elegir día de la semana" });
    await expect(week.getByRole("link", { name: /^miércoles 9 de diciembre: 1 chofer/ })).toHaveAttribute("aria-current", "date");

    // La orden demo (prevista el 25/10, sin salir) aparece como atrasada en el viaje del chofer, con su vehículo.
    const card = page.getByRole("article", { name: "Operador Demo" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("img", { name: "0 de 4 pallets cargados" })).toBeVisible();
    await expect(card.getByRole("region", { name: "Atrasadas" })).toContainText("prevista 25/10");
    await expect(card.getByRole("region", { name: "Atrasadas" })).toContainText("Se agregan automáticamente al viaje");
    await expect(card.getByRole("link", { name: /^Abrir la orden .* de Destinatario Demo/ })).toBeVisible();
    await fitsViewport(page);
    await page.screenshot({ path: testInfo.outputPath(`trip-planning-${width}.png`), fullPage: true });

    // Panel de vehículos: abre el diálogo del chofer y se cierra con Escape.
    await page.locator("summary", { hasText: "Vehículos" }).click();
    await page.getByRole("button", { name: "Editar vehículo de Operador Demo", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Editar vehículo" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Nombre o patente")).toHaveValue("Camión Demo");
    await expect(dialog.getByLabel("Capacidad (pallets)")).toHaveValue("4");
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();

    await page.getByRole("link", { name: "Semana siguiente", exact: true }).click();
    await expect(page).toHaveURL(/date=2026-12-16$/);
    await expect(page.getByRole("heading", { name: "Semana del 14 al 20 de diciembre", exact: true })).toBeVisible();
    await fitsViewport(page);
  });
}
