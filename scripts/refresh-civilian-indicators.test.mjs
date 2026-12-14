import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { comparableYears, economyNames, fetchPages, yearValues } from "./refresh-civilian-indicators.mjs";

const region = { id: "NAC", value: "North America" };
const fixture = [
  { id: "USA", name: "United States", region },
  { id: "HKG", name: "Hong Kong SAR, China", region },
  { id: "WLD", name: "World", region: { id: "NA", value: "Aggregates" } },
  { id: "HIC", name: "High income", region: { id: "HIC", value: "Aggregates" } },
  { id: "ABC", name: "Missing classification", region: { id: "", value: "" } },
];
const code = "SP.POP.TOTL";
const obs = (iso3, value, options = {}) => ({ countryiso3code: iso3, value, date: "2024", indicator: { id: code }, ...options });

test("filters aggregate codes from official region metadata while keeping individually listed economies", () => {
  assert.deepEqual([...economyNames(fixture)], [["USA", "United States"], ["HKG", "Hong Kong SAR, China"]]);
  assert.throws(() => economyNames([fixture[0], fixture[0]]), /Duplicate World Bank economy/);
});

test("keeps a published zero, not null, invalid entries, unexpected indicators or aggregates", () => {
  const values = yearValues([
    obs("USA", 0), obs("HKG", null), obs("WLD", 100), obs("ABC", 10),
    obs("USA", "10"), obs("USA", -1), obs("USA", 2, { indicator: { id: "other" } }),
    obs("USA", 5, { date: "2024.0" }), obs("USA", 7, { date: "2022" }),
  ], economyNames(fixture), code, 2023, 2025);
  assert.deepEqual(values, { 2024: { USA: 0 } });
  assert.throws(() => yearValues([obs("USA", 1), obs("USA", 2)], economyNames(fixture), code, 2023, 2025), /Duplicate World Bank observation/);
});

test("selects the most recent broadly covered year and does not fabricate partial years", () => {
  const values = { 2021: { a: 10, b: 10, c: 10 }, 2022: { a: 10, b: 10 }, 2023: { a: 10 } };
  assert.deepEqual(comparableYears(values, 2), { defaultYear: 2021, availableYears: [2022, 2021] });
  assert.throws(() => comparableYears(values, 4), /minimum reporting coverage/);
});

test("rejects incomplete or inconsistent upstream pagination", async () => {
  const load = (url) => {
    const page = Number(new URL(url).searchParams.get("page"));
    return [{ page: String(page), pages: "2", total: "2" }, [page]];
  };
  assert.deepEqual(await fetchPages("country", {}, load), { rows: [1, 2], sourceUpdated: undefined });
  await assert.rejects(() => fetchPages("country", {}, () => [{ page: 1, pages: 1, total: 2 }, [1]]), /Incomplete/);
  await assert.rejects(() => fetchPages("country", {}, () => [{ page: 1, pages: 2, total: 2 }, [1]]), /inconsistent/);
});

test("packaged snapshots have the three public sources, adequate coverage and no aggregates", async () => {
  const snapshot = JSON.parse(await readFile(new URL("../src/lib/civilian-indicators/snapshot.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(snapshot.series), ["population", "gdpPpp", "landArea"]);
  assert.match(snapshot.snapshotDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(snapshot.economies.WLD, undefined);
  assert.equal(snapshot.economies.HIC, undefined);
  assert.ok(snapshot.economies.XKX);
  assert.ok(snapshot.economies.HKG);
  for (const series of Object.values(snapshot.series)) {
    assert.equal(series.defaultYear, comparableYears(series.values).defaultYear);
    assert.ok(Object.keys(series.values[series.defaultYear]).length >= 150);
    for (const byCountry of Object.values(series.values)) {
      for (const [iso3, value] of Object.entries(byCountry)) {
        assert.ok(Object.hasOwn(snapshot.economies, iso3));
        assert.ok(Number.isFinite(value) && value >= 0);
      }
    }
  }
});
