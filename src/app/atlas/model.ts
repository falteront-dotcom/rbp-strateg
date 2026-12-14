export const INDICATORS = {
  population: { label: "Население", unit: "чел." },
  gdpPpp: { label: "ВВП по ППС", unit: "межд. долл. в текущих ценах" },
  landArea: { label: "Площадь суши", unit: "км²" },
} as const;

export type Metric = keyof typeof INDICATORS;
export type Observation = { iso3: string; value: number; year: number; name?: string };
export type IndicatorData = {
  source: string;
  snapshotDate: string;
  licenseUrl: string;
  series: { id: Metric; code: string; unit: string; sourceUrl: string; sourceUpdated: string | null };
  year: number;
  availableYears: number[];
  coverage: { reported: number; economies: number };
  countries: Observation[];
};

export const COLORS = ["#204a5a", "#27788b", "#32a6ad", "#7bd1b8", "#f0d894"];
export const NO_DATA_COLOR = "#26333b";
const fullFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const compactFormat = new Intl.NumberFormat("ru-RU", {
  maximumSignificantDigits: 3,
  notation: "compact",
});

export function isMetric(value: string | null): value is Metric {
  return value !== null && Object.hasOwn(INDICATORS, value);
}

export function printValue(value: number, compact = false) {
  return (compact ? compactFormat : fullFormat).format(value);
}

export function validValue(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** Equal intervals in log(1+x); zero is measured data, not a missing value. */
export function makeScale(values: readonly number[]) {
  const clean = values.filter(validValue);
  if (!clean.length) return { bins: [], color: () => NO_DATA_COLOR };
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const low = Math.log1p(min);
  const high = Math.log1p(max);
  const bins = min === max
    ? [{ start: min, end: max, color: COLORS[2] }]
    : COLORS.map((color, index) => ({
        start: index === 0 ? min : Math.expm1(low + (high - low) * index / COLORS.length),
        end: index === COLORS.length - 1 ? max : Math.expm1(low + (high - low) * (index + 1) / COLORS.length),
        color,
      }));
  return {
    bins,
    color(value: unknown) {
      if (!validValue(value)) return NO_DATA_COLOR;
      return bins.find((bin, i) => value < bin.end || i === bins.length - 1)!.color;
    },
  };
}

export function parseAtlasLocation(search: string) {
  const params = new URLSearchParams(search);
  const indicator = params.get("indicator");
  const year = params.get("year");
  const iso = (value: string | null) => value && /^[A-Z]{3}$/.test(value) ? value : null;
  const country = iso(params.get("country"));
  const compare = iso(params.get("compare"));
  return {
    metric: isMetric(indicator) ? indicator : "population" as const,
    year: year && /^\d{4}$/.test(year) ? Number(year) : null,
    country,
    compare: compare === country ? null : compare,
  };
}
