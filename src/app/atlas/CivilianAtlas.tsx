"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { geoArea, geoEqualEarth, geoPath } from "d3-geo";
import { ArrowDownUp, ChartNoAxesColumn, Globe2, Map as MapIcon, Minus, Plus, RotateCcw, Search, X } from "lucide-react";
import { getISOFromFeature, type CountryCollection, type CountryFeature } from "@/lib/geo/country-boundaries";
import { COUNTRY_NAMES_RU } from "@/lib/geo/country-names-ru";
import { INDICATORS, NO_DATA_COLOR, isMetric, makeScale, parseAtlasLocation, printValue, validValue, type IndicatorData } from "./model";
import styles from "./atlas.module.css";

const WIDTH = 1000;
const HEIGHT = 520;
const sphere = { type: "Sphere" } as const;
const path = geoPath(geoEqualEarth().fitExtent([[12, 12], [WIDTH - 12, HEIGHT - 12]], sphere));
const ocean = path(sphere) ?? "";
const collator = new Intl.Collator("ru", { sensitivity: "base" });

type Shape = { iso: string | null; label: string; english: string; drawing: string; center: [number, number] };
type Row = { iso: string; name: string; english: string; value: number | null };
type Mode = "value" | "name";

function makeShape(feature: CountryFeature): Shape {
  const iso = getISOFromFeature(feature);
  // D3 expects small exterior rings clockwise. RFC 7946 input may use the opposite winding.
  const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  const coordinates = polygons.map((rings) =>
    geoArea({ type: "Polygon", coordinates: rings }) > 2 * Math.PI
      ? rings.map((ring) => [...ring].reverse())
      : rings,
  );
  const geometry = { type: "MultiPolygon" as const, coordinates };
  const [[left, top], [right, bottom]] = path.bounds(geometry);
  const center: [number, number] = Number.isFinite(left + top + right + bottom)
    ? [(left + right) / 2, (top + bottom) / 2] : [WIDTH / 2, HEIGHT / 2];
  return {
    iso,
    label: (iso && COUNTRY_NAMES_RU[iso]) || feature.properties.NAME || "Без названия",
    english: feature.properties.NAME_LONG || feature.properties.NAME || "",
    drawing: path(geometry) ?? "",
    center,
  };
}

export default function CivilianAtlas({ initial }: { initial: ReturnType<typeof parseAtlasLocation> }) {
  const [config, setConfig] = useState(initial);
  const [data, setData] = useState<IndicatorData | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [geoError, setGeoError] = useState(false);
  const [dataError, setDataError] = useState("");
  const [dataAttempt, setDataAttempt] = useState(0);
  const [geoAttempt, setGeoAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<Mode>("value");
  const [hover, setHover] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [visible, setVisible] = useState(12);
  const inspector = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => setConfig(parseAtlasLocation(window.location.search));
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries({
      indicator: config.metric === "population" ? null : config.metric,
      year: config.year?.toString(),
      country: config.country,
      compare: config.compare,
    })) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const qs = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (qs ? "?" + qs : "") + window.location.hash);
  }, [config]);

  useEffect(() => {
    const signal = new AbortController();
    fetch("/data/countries.geojson", { signal: signal.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Boundaries unavailable");
        const collection: CountryCollection = await res.json();
        if (collection.type !== "FeatureCollection" || !collection.features?.length) throw new Error("Invalid boundaries");
        return collection.features.map(makeShape);
      })
      .then((result) => { if (!signal.signal.aborted) setShapes(result); })
      .catch(() => { if (!signal.signal.aborted) setGeoError(true); });
    return () => signal.abort();
  }, [geoAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ indicator: config.metric });
    if (config.year !== null) params.set("year", String(config.year));
    fetch("/api/civilian-indicators?" + params, { signal: controller.signal })
      .then(async (res) => {
        if ((res.status === 400 || res.status === 404) && config.year !== null) throw new Error("За выбранный год данных нет. Выбери год по умолчанию.");
        if (!res.ok) throw new Error("Не удалось загрузить показатели.");
        const payload: IndicatorData = await res.json();
        if (payload.series?.id !== config.metric || !payload.countries || !payload.availableYears) throw new Error("Ответ источника не распознан.");
        return payload;
      })
      .then((payload) => {
        if (!controller.signal.aborted) {
          setData(payload);
          setDataError("");
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setDataError(error instanceof Error ? error.message : "Не удалось загрузить показатели.");
      });
    return () => controller.abort();
  }, [config.metric, config.year, dataAttempt]);

  const active = data?.series.id === config.metric && data.year === (config.year ?? data.year) ? data : null;
  const yearOptions = data?.series.id === config.metric ? data.availableYears : [];
  const rows = useMemo(() => {
    const result = new Map<string, Row>();
    for (const shape of shapes) {
      if (shape.iso) result.set(shape.iso, { iso: shape.iso, name: shape.label, english: shape.english, value: null });
    }
    for (const obs of active?.countries ?? []) {
      const row = result.get(obs.iso3);
      result.set(obs.iso3, {
        iso: obs.iso3,
        name: row?.name ?? COUNTRY_NAMES_RU[obs.iso3] ?? obs.name ?? obs.iso3,
        english: row?.english ?? obs.name ?? "",
        value: validValue(obs.value) ? obs.value : null,
      });
    }
    return result;
  }, [active, shapes]);
  const scale = useMemo(() => makeScale((active?.countries ?? []).map(({ value }) => value)), [active]);
  const shown = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("ru").replaceAll("ё", "е");
    return [...rows.values()]
      .filter(({ iso, name, english }) => [iso, name, english].some((text) => text.toLocaleLowerCase("ru").replaceAll("ё", "е").includes(q)))
      .sort((a, b) => (order === "value" ? (b.value ?? -1) - (a.value ?? -1) : 0) || collator.compare(a.name, b.name));
  }, [rows, search, order]);
  const selected = config.country ? rows.get(config.country) : undefined;
  const comparison = config.compare ? rows.get(config.compare) : undefined;
  const focused = zoom > 1 && selected ? shapes.find((shape) => shape.iso === selected.iso) : undefined;
  const [cx, cy] = focused?.center ?? [WIDTH / 2, HEIGHT / 2];
  const viewW = WIDTH / zoom;
  const viewH = HEIGHT / zoom;
  const view = [Math.max(0, Math.min(WIDTH - viewW, cx - viewW / 2)), Math.max(0, Math.min(HEIGHT - viewH, cy - viewH / 2)), viewW, viewH].join(" ");
  const current = INDICATORS[config.metric];

  function select(iso: string) {
    setConfig((old) => old.country === iso ? old : {
      ...old, country: iso, compare: old.compare === iso ? old.country : old.compare,
    });
  }

  function revealInspectorOnMobile() {
    if (window.matchMedia("(max-width: 800px)").matches) inspector.current?.focus();
  }

  return (
    <main className={styles.main} data-civilian-atlas>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}><Globe2 size={21} /> РБП <span> / АТЛАС</span></Link>
        <span className={styles.eyebrow}>ОТКРЫТЫЕ ДАННЫЕ · WORLD BANK</span>
      </header>

      <section className={styles.intro}>
        <div className={styles.eyebrow}>01 / ГЕОГРАФИЯ И ЭКОНОМИКА</div>
        <h1>Гражданский атлас</h1>
        <p>Население, экономика и территория на одной карте. Сравнивай страны за один и тот же год, не принимая пропуски за нули.</p>
      </section>

      <section className={styles.toolbar} aria-label="Параметры карты">
        <div className={styles.metrics} role="group" aria-label="Показатель">
          {(Object.keys(INDICATORS)).map((key) => isMetric(key) && (
            <button type="button" key={key} aria-pressed={config.metric === key} onClick={() => {
              if (config.metric === key) return;
              setDataError("");
              setConfig((old) => ({ ...old, metric: key, year: null }));
            }}>{INDICATORS[key].label}</button>
          ))}
        </div>
        <label className={styles.year}>
          <span>Год</span>
          <select aria-label="Год" value={config.year ?? ""} onChange={(event) => {
            setDataError("");
            setConfig((old) => ({ ...old, year: event.target.value ? Number(event.target.value) : null }));
          }}>
            <option value="">По умолчанию{active && config.year === null ? " · " + active.year : ""}</option>
            {[...new Set([...yearOptions, ...(config.year !== null ? [config.year] : [])])].sort((a,b) => b-a).map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
      </section>

      <div className={styles.grid}>
        <section className={styles.mapCard} aria-label="Карта стран">
          <div className={styles.mapHead}>
            <div><MapIcon size={17} /> <h2>{current.label}{active ? " · " + active.year : ""}</h2></div>
            <div className={styles.zoom}>
              <button type="button" aria-label="Уменьшить масштаб" disabled={zoom === 1} onClick={() => setZoom(Math.max(1, zoom / 1.6))}><Minus size={16} /></button>
              <button type="button" aria-label="Увеличить масштаб" disabled={zoom >= 4} onClick={() => setZoom(Math.min(4, zoom * 1.6))}><Plus size={16} /></button>
              <button type="button" aria-label="Весь мир" disabled={zoom === 1} onClick={() => setZoom(1)}><RotateCcw size={15} /></button>
            </div>
          </div>
          <div className={styles.mapFrame}>
            {shapes.length > 0 ? (
              <svg viewBox={view} className={styles.map} role="img" aria-label="Карта мира. Для навигации с клавиатуры доступен список стран." onPointerLeave={() => setHover(null)}>
                <path d={ocean} fill="#111f29" stroke="#30434d" />
                {shapes.map(({ iso, drawing }, index) => (
                  <path
                    key={index}
                    data-atlas-iso={iso ?? undefined}
                    className={iso ? styles.shape : undefined}
                    d={drawing}
                    fill={scale.color(iso ? rows.get(iso)?.value : null)}
                    stroke={iso && iso === config.country ? "#ffe8a5" : iso && iso === config.compare ? "#cbb9ff" : iso && iso === hover ? "#dae9eb" : "#18252d"}
                    strokeWidth={iso && [config.country, config.compare, hover].includes(iso) ? 1.6 : 0.45}
                    vectorEffect="non-scaling-stroke"
                    onPointerEnter={iso ? () => setHover(iso) : undefined}
                    onClick={iso ? () => select(iso) : undefined}
                  />
                ))}
              </svg>
            ) : <div className={styles.mapMessage} role="status">{geoError ? <>
              Границы не загрузились. <button type="button" onClick={() => { setGeoError(false); setGeoAttempt((n) => n + 1); }}>Повторить</button>
            </> : "Загрузка границ…"}</div>}
            {hover && rows.get(hover) && <div className={styles.tooltip} aria-hidden="true">
              {rows.get(hover)?.name} · {rows.get(hover)?.value == null ? "нет данных" : printValue(rows.get(hover)!.value!, true)}
            </div>}
          </div>
          <div className={styles.legend}>
            <div className={styles.legendHead}><span>{current.unit}</span><span>{scale.bins.length > 1 ? "Логарифмическая шкала" : ""}</span></div>
            {scale.bins.length > 0 && <div className={styles.bins}>
              {scale.bins.map(({ start, end, color }) => <div key={color} title={printValue(start) + " – " + printValue(end)}>
                <div style={{ backgroundColor: color }} /><span>{printValue(start, true)}</span>
              </div>)}
              <span className={styles.max}>{printValue(scale.bins.at(-1)!.end, true)}</span>
            </div>}
            <div className={styles.legendFoot}><span><i style={{ backgroundColor: NO_DATA_COLOR }} /> Нет данных</span><a href="https://www.naturalearthdata.com/">Границы: Natural Earth</a></div>
          </div>
        </section>

        <aside className={styles.details} aria-label="Данные и сравнение">
          <div className={styles.stats}>
            <div className={styles.eyebrow}><ChartNoAxesColumn size={15} /> ПОКРЫТИЕ ДАННЫХ</div>
            {active ? <>
              <div className={styles.coverage}>{active.coverage.reported} <span>/ {active.coverage.economies}</span></div>
              <p>экономик с наблюдением за {active.year} год</p>
              <div className={styles.provenance}><a href={active.series.sourceUrl}>{active.source} ↗</a><span>Снимок: {active.snapshotDate}{active.series.sourceUpdated ? " · Источник: " + active.series.sourceUpdated : ""}</span><a href={active.licenseUrl}>Условия использования данных ↗</a></div>
            </> : dataError ? <div role="alert" className={styles.error}>
              <p>{dataError}</p><button type="button" onClick={() => {
                setDataError("");
                setConfig((old) => ({ ...old, year: null }));
                setDataAttempt((n) => n + 1);
              }}>Повторить с годом по умолчанию</button>
            </div> : <p role="status">Загрузка показателей…</p>}
          </div>
          <div className={styles.stats} aria-live="polite" ref={inspector} tabIndex={-1}>
            <div className={styles.eyebrow}>ВЫБРАННАЯ СТРАНА</div>
            {selected ? <>
              <h2>{selected.name} <small>{selected.iso}</small></h2>
              <p className={styles.observation}>{selected.value === null ? "Нет данных" : printValue(selected.value)}</p>
              {selected.value !== null && <p>{current.unit} · {active?.year}</p>}
              {comparison ? <div className={styles.comparison}>
                <button type="button" aria-label="Убрать страну из сравнения" onClick={() => setConfig((old) => ({ ...old, compare: null }))}><X size={15} /></button>
                <span>СРАВНЕНИЕ · {comparison.iso}</span>
                <h3>{comparison.name}</h3>
                <p>{comparison.value === null ? "Нет данных" : printValue(comparison.value) + " " + current.unit}</p>
              </div> : <p className={styles.hint}>Добавь вторую страну через «+» в списке ниже.</p>}
            </> : <p>Выбери страну на карте или в списке ниже.</p>}
          </div>
        </aside>
      </div>

      <section className={styles.catalog} aria-labelledby="atlas-catalog">
        <div className={styles.catalogHead}>
          <div><div className={styles.eyebrow}>02 / КАТАЛОГ</div><h2 id="atlas-catalog">Страны и территории</h2></div>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <input type="search" value={search} placeholder="Например, Эстония или EST" aria-label="Поиск страны" onChange={(event) => { setSearch(event.target.value); setVisible(12); }} />
          </label>
        </div>
        <table className={styles.table}>
          <thead><tr>
            <th scope="col" aria-sort={order === "name" ? "ascending" : "none"}><button type="button" onClick={() => setOrder("name")}>Страна <ArrowDownUp size={12}/></button></th>
            <th scope="col" aria-sort={order === "value" ? "descending" : "none"}><button type="button" onClick={() => setOrder("value")}>{current.label} <ArrowDownUp size={12}/></button></th>
            <th scope="col"><span className={styles.sr}>Сравнение</span></th>
          </tr></thead>
          <tbody>
            {shown.slice(0, visible).map((row) => <tr key={row.iso} data-selected={config.country === row.iso}>
              <td><button className={styles.rowName} type="button" aria-pressed={config.country === row.iso} onClick={() => { select(row.iso); revealInspectorOnMobile(); }}>{row.name} <small>{row.iso}</small></button></td>
              <td>{row.value === null ? <span className={styles.muted}>Нет данных</span> : printValue(row.value, true)}</td>
              <td>{config.country && row.iso !== config.country && <button className={styles.add} type="button" aria-label={"Сравнить: " + row.name} aria-pressed={config.compare === row.iso} onClick={() => { setConfig((old) => ({ ...old, compare: old.compare === row.iso ? null : row.iso })); revealInspectorOnMobile(); }}><Plus size={16} /></button>}</td>
            </tr>)}
          </tbody>
        </table>
        {!shown.length && <p>{search.trim() ? "Ничего не найдено." : "Каталог пока пуст."}</p>}
        {shown.length > visible && <button type="button" className={styles.more} onClick={() => setVisible((n) => n + 24)}>Показать ещё · {shown.length - visible}</button>}
      </section>

      <footer className={styles.footer}>
        Статистика Всемирного банка. Границы и названия на карте не означают признания притязаний или статуса территорий.
      </footer>
    </main>
  );
}
