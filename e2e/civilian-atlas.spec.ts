import { expect, test } from "@playwright/test";
import { makeScale, NO_DATA_COLOR, parseAtlasLocation } from "../src/app/atlas/model";

test("the color scale distinguishes zero, missing, and uniform observations", () => {
  const scale = makeScale([0, 10, 1000]);
  expect(scale.color(0)).not.toBe(NO_DATA_COLOR);
  expect(scale.color(1000)).not.toBe(scale.color(0));
  expect(scale.color(null)).toBe(NO_DATA_COLOR);
  expect(scale.color(Number.POSITIVE_INFINITY)).toBe(NO_DATA_COLOR);
  expect(makeScale([0, 0]).bins).toHaveLength(1);
  expect(makeScale([]).color(0)).toBe(NO_DATA_COLOR);
});

test("atlas URL validates metric, year, and country", () => {
  expect(parseAtlasLocation("?indicator=landArea&year=2020&country=EST&compare=FIN"))
    .toEqual({ metric: "landArea", year: 2020, country: "EST", compare: "FIN" });
  expect(parseAtlasLocation("?indicator=constructor&year=oops&country=123"))
    .toEqual({ metric: "population", year: null, country: null, compare: null });
});

test("mobile atlas compares countries in one year and preserves the view on reload", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/atlas");
  const map = page.getByRole("region", { name: "Карта стран" });
  await expect(map.locator('[data-atlas-iso="EST"]')).toBeVisible();
  await expect(map.getByRole("heading", { name: /Население · 20\d\d/ })).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Поиск страны" });
  await search.fill("EST");
  await page.getByRole("button", { name: "Эстония EST", exact: true }).click();
  await search.fill("FIN");
  await page.getByRole("button", { name: "Сравнить: Финляндия", exact: true }).click();
  await page.getByRole("button", { name: "ВВП по ППС", exact: true }).first().click();
  await page.getByLabel("Год", { exact: true }).selectOption("2020");
  await expect(map.getByRole("heading", { name: "ВВП по ППС · 2020" })).toBeVisible();
  const details = page.getByRole("complementary", { name: "Данные и сравнение" });
  await expect(details.getByRole("heading", { name: /Эстония/ })).toBeVisible();
  await expect(details.getByRole("heading", { name: "Финляндия" })).toBeVisible();
  await expect(details.getByRole("link", { name: /World Bank/i })).toHaveAttribute("href", /NY\.GDP\.MKTP\.PP\.CD/);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.reload();
  await expect(map.getByRole("heading", { name: "ВВП по ППС · 2020" })).toBeVisible();
  await expect(details.getByRole("heading", { name: "Финляндия" })).toBeVisible();
});

test("atlas recovers data after an API error without hiding boundaries", async ({ page }) => {
  await page.route("**/api/civilian-indicators?*", (route) => route.fulfill({ status: 503, body: "{}" }), { times: 1 });
  await page.goto("/atlas");
  await expect(page.getByRole("alert").filter({ hasText: "Не удалось загрузить показатели" })).toBeVisible();
  await expect(page.locator('[data-atlas-iso="EST"]')).toBeVisible();
  await page.getByRole("button", { name: "Повторить с годом по умолчанию" }).click();
  await expect(page.getByRole("heading", { name: /Население · 20\d\d/ })).toBeVisible();
});

test("map country clicks select the same geography highlighted in the atlas", async ({ page }) => {
  await page.goto("/atlas");
  await expect(page.getByRole("heading", { name: /Население · 20\d\d/ })).toBeVisible();
  const result = await page.locator('[data-atlas-iso="AUS"]').evaluate((polygon: SVGPathElement) => {
    const bounds = polygon.getBBox(), matrix = polygon.getScreenCTM();
    const point = new DOMPoint(bounds.x + bounds.width * .55, bounds.y + bounds.height * .38).matrixTransform(matrix!);
    return { x: point.x, y: point.y, hit: document.elementFromPoint(point.x, point.y)?.getAttribute("data-atlas-iso") };
  });
  expect(result.hit).toBe("AUS");
  await page.mouse.click(result.x, result.y);
  await expect(page.getByRole("heading", { name: "Австралия AUS" })).toBeVisible();
});
