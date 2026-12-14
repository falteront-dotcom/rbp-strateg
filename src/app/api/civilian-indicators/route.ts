import { getCivilianSeries, isCivilianIndicatorId } from "@/lib/civilian-indicators";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const indicator = params.get("indicator") ?? "population";
  const year = params.get("year");
  if (!isCivilianIndicatorId(indicator)) {
    return Response.json({ error: "Unknown indicator", availableIndicators: ["population", "gdpPpp", "landArea"] }, { status: 400 });
  }
  if (year !== null && !/^\d{4}$/.test(year)) {
    return Response.json({ error: "Year must be YYYY" }, { status: 400 });
  }

  const result = getCivilianSeries(indicator, year === null ? undefined : Number(year));
  if (!result.ok) {
    return Response.json({ error: "Year not available", availableYears: result.availableYears }, { status: 400 });
  }
  return Response.json(result.data, {
    headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" },
  });
}
