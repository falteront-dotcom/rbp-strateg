import snapshot from "./snapshot.json";

export type CivilianIndicatorId = keyof typeof snapshot.series;
const seriesById = snapshot.series;
const economyNames: Readonly<Record<string, string>> = snapshot.economies;

export function isCivilianIndicatorId(value: string): value is CivilianIndicatorId {
  return Object.prototype.hasOwnProperty.call(seriesById, value);
}

export function getCivilianSeries(id: CivilianIndicatorId, year?: number) {
  const { values, defaultYear, ...metadata } = seriesById[id];
  const byYear: Readonly<Record<number, Readonly<Record<string, number>>>> = values;
  const availableYears = Object.keys(byYear).map(Number).sort((a, b) => b - a);
  const reportedYear = year ?? defaultYear;
  const observations = byYear[reportedYear];
  if (!observations) return { ok: false as const, availableYears };

  const countries = Object.entries(observations).map(([iso3, value]) => ({
    iso3, name: economyNames[iso3], value, year: reportedYear,
  }));
  return {
    ok: true as const,
    data: {
      source: snapshot.source,
      licenseUrl: snapshot.licenseUrl,
      snapshotDate: snapshot.snapshotDate,
      series: { id, ...metadata },
      year: reportedYear,
      availableYears,
      coverage: { reported: countries.length, economies: Object.keys(economyNames).length },
      countries,
    },
  };
}
