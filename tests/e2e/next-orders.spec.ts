import { expect, test, type APIRequestContext, type BrowserContext } from "@playwright/test";

async function session(context: BrowserContext, request: APIRequestContext, role: string) {
  const response = await request.get(`http://127.0.0.1:54329/test/session?role=${role}`);
  expect(response.ok()).toBeTruthy();
  const data = await response.json();
  await context.addCookies([{
    name: "sb-127-auth-token", value: `base64-${Buffer.from(JSON.stringify(data)).toString("base64url")}`,
    domain: "127.0.0.1", path: "/",
  }]);
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// Mismas fechas que scripts/e2e-forecast-supabase.mjs: "Cliente próximo" despachó hace 20, 10 y 2 días (ciclo de 9 días,
// rango ±1) y "Cliente atrasado" hace 60, 50 y 40 días. "Cliente nuevo" tiene un solo despacho: no tiene fecha.
function day(offset: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
const nextDate = day(7);
const lateDate = day(-30);
const monthOf = (date: string) => date.slice(0, 7);
const dayName = (date: string) => `${Number(date.slice(8, 10))} de ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
const short = (date: string) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}`;

test("logística ve el calendario y el detalle del día en una hoja en el celular", async ({ page, context, request }, testInfo) => {
  test.setTimeout(180_000);
  await session(context, request, "logistics_manager");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dashboard/next-orders?mes=${monthOf(nextDate)}`);
  await expect(page.getByRole("heading", { name: "Próximos pedidos", exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("status").filter({ hasText: /estimados? en / })).toContainText(MONTHS[Number(nextDate.slice(5, 7)) - 1]);
  await expect(page.getByText("Cliente nuevo")).toHaveCount(0);

  const nextDay = page.getByRole("button", { name: new RegExp(`^${dayName(nextDate)}: 1 pedido estimado`) });
  await nextDay.click();
  const sheet = page.getByRole("dialog", { name: `Pedidos del ${dayName(nextDate)}` });
  await expect(sheet).toBeVisible();
  for (const text of ["Cliente próximo", "Cada 9 días", "3 despachos confirmados", "~20 cajas por pedido", `${short(day(6))} al ${short(day(8))}`]) {
    await expect(sheet).toContainText(text);
  }
  // La hoja entra con una animación desde abajo: se espera a que quede apoyada en el borde de la pantalla.
  await expect.poll(async () => { const box = await sheet.boundingBox(); return box ? Math.round(box.y + box.height) : null; }).toBeLessThanOrEqual(844);
  await page.screenshot({ path: testInfo.outputPath("next-orders-sheet.png") });
  await page.keyboard.press("Escape");
  await expect(sheet).not.toBeVisible();
  await expect(nextDay).toBeFocused();

  // En el mes actual, el atrasado de un mes anterior se avisa arriba del calendario con un link a su mes.
  await page.goto("/dashboard/next-orders");
  if (monthOf(lateDate) < monthOf(day(0))) {
    const lateMonth = MONTHS[Number(lateDate.slice(5, 7)) - 1];
    await expect(page.getByText("1 cliente con fecha superada en meses anteriores", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: `Ver ${lateMonth}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`mes=${monthOf(lateDate)}$`));
    await expect(page.getByText("1 cliente con fecha superada en meses anteriores", { exact: true })).toHaveCount(0);
  } else {
    await page.goto(`/dashboard/next-orders?mes=${monthOf(lateDate)}`);
  }
  await page.getByRole("button", { name: new RegExp(`^${dayName(lateDate)}: 1 pedido estimado, 1 atrasado`) }).click();
  const lateSheet = page.getByRole("dialog", { name: `Pedidos del ${dayName(lateDate)}` });
  await expect(lateSheet).toContainText("Cliente atrasado");
  await expect(lateSheet).toContainText(/Atrasado \d+ días/);
  await lateSheet.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(lateSheet).not.toBeVisible();

  await page.getByText("Cómo calculamos las fechas", { exact: true }).click();
  await expect(page.getByText(/no garantiza una fecha/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});

for (const width of [320, 768, 1280]) {
  test(`el calendario no desborda y el detalle del día entra en pantalla a ${width}px`, async ({ page, context, request }, testInfo) => {
    test.setTimeout(180_000);
    await session(context, request, "logistics_manager");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/dashboard/next-orders?mes=${monthOf(nextDate)}`);
    await expect(page.getByRole("heading", { name: "Próximos pedidos", exact: true })).toBeVisible({ timeout: 60_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    if (width >= 1024) await expect(page.getByText("~ Cliente próximo", { exact: true })).toBeVisible();

    const nextDay = page.getByRole("button", { name: new RegExp(`^${dayName(nextDate)}: 1 pedido estimado`) });
    await nextDay.hover();
    await expect(page.locator('.upcoming-cell[data-range="true"]').first()).toBeAttached();
    await nextDay.click();
    const detail = page.getByRole("dialog", { name: `Pedidos del ${dayName(nextDate)}` });
    await expect(detail).toBeVisible();
    await expect(detail).toContainText("Cliente próximo");
    const box = await detail.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await page.screenshot({ path: testInfo.outputPath(`next-orders-${width}.png`), fullPage: true });
    await page.keyboard.press("Escape");
    await expect(detail).not.toBeVisible();
    await expect(nextDay).toBeFocused();

    const following = Number(nextDate.slice(5, 7)) % 12;
    await page.getByRole("link", { name: /^Mes siguiente/ }).click();
    await expect(page).toHaveURL(new RegExp(`mes=\\d{4}-${String(following + 1).padStart(2, "0")}$`));
    await expect(page.getByRole("status").filter({ hasText: /estimados? en / })).toContainText(MONTHS[following]);
  });
}

test("depósito no accede a las estimaciones ni ve el enlace de logística", async ({ page, context, request }) => {
  test.setTimeout(180_000);
  await session(context, request, "warehouse_operator");
  await page.goto("/dashboard/next-orders");
  await expect(page.getByRole("heading", { name: "Confirmar despacho", exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: "Próximos pedidos", exact: true })).toHaveCount(0);
});

test("un fallo de consulta muestra error y permite reintentar", async ({ page, context, request }) => {
  test.setTimeout(180_000);
  await session(context, request, "logistics_manager");
  await request.get("http://127.0.0.1:54329/test/failure?enabled=1");
  try {
    await page.goto("/dashboard/next-orders");
    await expect(page.getByRole("heading", { name: "No se pudieron calcular los próximos pedidos" })).toBeVisible({ timeout: 60_000 });
    await request.get("http://127.0.0.1:54329/test/failure?enabled=0");
    await page.getByRole("button", { name: "Reintentar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Próximos pedidos", exact: true })).toBeVisible();
  } finally { await request.get("http://127.0.0.1:54329/test/failure?enabled=0"); }
});
