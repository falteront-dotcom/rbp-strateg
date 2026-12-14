import { expect, test } from "@playwright/test";

test("civilian series returns a common year, explicit units and only reported economies", async ({ request }) => {
  const response = await request.get("/api/civilian-indicators?indicator=population");
  expect(response.ok()).toBe(true);
  const result = await response.json();
  expect(result.source).toContain("World Bank");
  expect(result.series.code).toBe("SP.POP.TOTL");
  expect(result.series.unit).toBe("people");
  expect(result.availableYears).toContain(result.year);
  expect(result.countries).toHaveLength(result.coverage.reported);
  expect(result.coverage.economies).toBeGreaterThanOrEqual(result.coverage.reported);
  expect(result.countries.every((item: { year: number; iso3: string }) =>
    item.year === result.year && item.iso3 !== "WLD")).toBe(true);
  expect(result.countries.find((item: { iso3: string }) => item.iso3 === "USA")?.name).toBe("United States");
});

test("invalid indicators and years return a readable 400 response", async ({ request }) => {
  for (const query of ["indicator=__proto__", "indicator=invalid", "year=bad", "year=0000"]) {
    expect((await request.get(`/api/civilian-indicators?${query}`)).status()).toBe(400);
  }
  const years = await (await request.get("/api/civilian-indicators?indicator=landArea")).json();
  const year = years.availableYears.at(-1);
  const prior = await request.get(`/api/civilian-indicators?indicator=landArea&year=${year}`);
  expect(prior.ok()).toBe(true);
  expect((await prior.json()).year).toBe(year);
});
