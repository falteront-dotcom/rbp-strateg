/**
 * Generate the civilian atlas snapshot using only public WDI observations.
 * Run from anywhere: node scripts/refresh-civilian-indicators.mjs
 * No database access, application boot, credential use, or git operations.
 */
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const WB_API = "https://api.worldbank.org/v2";
const SNAPSHOT = new URL("../src/lib/civilian-indicators/snapshot.json", import.meta.url);
const ISO3 = /^[A-Z]{3}$/;
const PAGE_SIZE = "1000";
const MAX_PAGES = 20;
const WORLD_DEVELOPMENT_INDICATORS = "2";
const MIN_ECONOMIES = 190;
const MIN_REPORTED = 150;

export const SERIES = {
  population: { code: "SP.POP.TOTL", unit: "people" },
  gdpPpp: { code: "NY.GDP.MKTP.PP.CD", unit: "current international $" },
  landArea: { code: "AG.LND.TOTL.K2", unit: "km²" },
};

/** Keep individually listed World Bank economies, not aggregate regions/income groups. */
export function economyNames(metadata) {
  const names = new Map();
  for (const row of metadata) {
    const iso3 = row?.id;
    const region = row?.region;
    if (!ISO3.test(iso3 ?? "") || !region?.id || !region.value ||
        region.id === "NA" || region.value.trim() === "Aggregates") continue;
    if (typeof row.name !== "string" || !row.name.trim()) continue;
    if (names.has(iso3)) throw new Error(`Duplicate World Bank economy: ${iso3}`);
    names.set(iso3, row.name.trim());
  }
  return names;
}

/** One finite nonnegative published observation per economy, indicator, and year. */
export function yearValues(records, names, code, minYear, maxYear) {
  const bins = new Map();
  for (const row of records) {
    const iso3 = row?.countryiso3code;
    const rawYear = row?.date;
    if (!names.has(iso3) || row.indicator?.id !== code ||
        typeof rawYear !== "string" || !/^\d{4}$/.test(rawYear)) continue;
    const year = Number(rawYear);
    const value = row.value;
    if (year < minYear || year > maxYear ||
        typeof value !== "number" || !Number.isFinite(value) || value < 0) continue;
    const values = bins.get(year) ?? new Map();
    if (values.has(iso3)) throw new Error(`Duplicate World Bank observation: ${code}/${iso3}/${year}`);
    values.set(iso3, value);
    bins.set(year, values);
  }
  return Object.fromEntries([...bins].map(([year, values]) => [
    year, Object.fromEntries([...values].sort(([a], [b]) => a.localeCompare(b, "en"))),
  ]));
}

/** Default to the newest broadly comparable year, not a few early reports. */
export function comparableYears(valuesByYear, minimumReports = MIN_REPORTED) {
  const counts = Object.entries(valuesByYear).map(([year, values]) => [Number(year), Object.keys(values).length]);
  const availableYears = counts.filter(([, count]) => count >= minimumReports)
    .map(([year]) => year).sort((a, b) => b - a);
  const maxCount = Math.max(0, ...counts.map(([, count]) => count));
  const threshold = Math.max(minimumReports, Math.ceil(maxCount * 0.9));
  const defaultYear = availableYears.find((year) => Object.keys(valuesByYear[year]).length >= threshold);
  if (!defaultYear) throw new Error(`No World Bank year met minimum reporting coverage (${threshold})`);
  return { defaultYear, availableYears };
}

async function fetchPage(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 750));
      continue;
    }
    if (response.ok) return response.json();
    if (attempt === 2 || (response.status < 500 && response.status !== 429)) {
      throw new Error(`World Bank returned HTTP ${response.status} for ${url}`);
    }
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 750));
  }
  throw new Error(`World Bank request failed for ${url}`);
}

export async function fetchPages(path, query = {}, readPage = fetchPage) {
  const rows = [];
  let pages = 1;
  let total;
  let sourceUpdated;
  for (let page = 1; page <= pages; page++) {
    const params = new URLSearchParams({ format: "json", per_page: PAGE_SIZE, ...query, page: String(page) });
    const data = await readPage(`${WB_API}/${path}?${params}`);
    const [meta, records] = Array.isArray(data) ? data : [];
    const reportedPages = Number(meta?.pages);
    const reportedTotal = Number(meta?.total);
    if (!Array.isArray(records) || Number(meta?.page) !== page ||
        !Number.isInteger(reportedPages) || reportedPages < 1 || reportedPages > MAX_PAGES ||
        !Number.isInteger(reportedTotal) || reportedTotal < 0 ||
        (page > 1 && (reportedPages !== pages || reportedTotal !== total))) {
      throw new Error(`Malformed or inconsistent World Bank response: ${path} page ${page}`);
    }
    pages = reportedPages;
    total = reportedTotal;
    if (typeof meta.lastupdated === "string" && /^\d{4}-\d{2}-\d{2}$/.test(meta.lastupdated)) {
      if (sourceUpdated && sourceUpdated !== meta.lastupdated) throw new Error(`World Bank changed during pagination: ${path}`);
      sourceUpdated = meta.lastupdated;
    }
    rows.push(...records);
  }
  if (rows.length !== total) throw new Error(`Incomplete World Bank response for ${path}: ${rows.length}/${total}`);
  return { rows, sourceUpdated };
}

async function makeSnapshot() {
  const maxYear = new Date().getUTCFullYear() - 1;
  const minYear = maxYear - 5;
  const { rows: metadata } = await fetchPages("country");
  const names = economyNames(metadata);
  if (names.size < MIN_ECONOMIES) throw new Error(`Incomplete World Bank economy metadata: ${names.size}`);

  const datasets = await Promise.all(Object.entries(SERIES).map(async ([id, { code, unit }]) => {
    const { rows, sourceUpdated } = await fetchPages(`country/all/indicator/${code}`, {
      source: WORLD_DEVELOPMENT_INDICATORS, date: `${minYear}:${maxYear}`,
    });
    const values = yearValues(rows, names, code, minYear, maxYear);
    const { defaultYear, availableYears } = comparableYears(values);
    return [id, {
      code, unit, sourceUrl: `https://data.worldbank.org/indicator/${code}`,
      sourceUpdated: sourceUpdated ?? null, defaultYear,
      values: Object.fromEntries(availableYears.map((year) => [year, values[year]])),
    }];
  }));
  return {
    version: 1,
    source: "World Bank · World Development Indicators",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    economies: Object.fromEntries([...names].sort(([a], [b]) => a.localeCompare(b, "en"))),
    series: Object.fromEntries(datasets),
  };
}

// Keep per-year objects on one line to make this a small, diffable fixture.
function serialize(snapshot) {
  return JSON.stringify(snapshot, null, 2).replace(
    /(        "\d{4}": \{)\n([^}]+)\n        \}/g,
    (_, key, entries) => `${key}${entries.trim().replace(/,\n\s*/g, ", ")}}`,
  ) + "\n";
}

async function main() {
  const next = await makeSnapshot();
  let existing;
  try {
    existing = JSON.parse(await readFile(SNAPSHOT, "utf8"));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  // An unchanged upstream dataset should not produce timestamp-only churn.
  const snapshotDate = new Date().toISOString().slice(0, 10);
  if (existing) {
    const previous = { ...existing };
    delete previous.snapshotDate;
    if (JSON.stringify(previous) === JSON.stringify(next)) {
      console.log("Civilian WDI snapshot is unchanged.");
      return;
    }
  }
  const temp = pathToFileURL(`${fileURLToPath(SNAPSHOT)}.${process.pid}.tmp`);
  try {
    await writeFile(temp, serialize({ ...next, snapshotDate }), { flag: "wx" });
    await rename(temp, SNAPSHOT);
  } finally {
    await rm(temp, { force: true });
  }
  for (const [id, series] of Object.entries(next.series)) {
    console.log(`${id}: ${series.defaultYear}, ${Object.keys(series.values[series.defaultYear]).length}/${Object.keys(next.economies).length} economies`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error); process.exitCode = 1; });
}
