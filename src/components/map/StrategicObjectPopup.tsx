"use client";

import { Popup } from "react-map-gl/maplibre";
import type { LngLatLike } from "maplibre-gl";
import type { StrategicObject, StrategicObjectType } from "@/lib/geo/strategic-objects";

interface StrategicObjectPopupProps {
  object: StrategicObject | null;
  longitude: number;
  latitude: number;
  onCountryClick: (iso: string) => void;
  onClose: () => void;
}

const TYPE_LABELS: Record<StrategicObjectType, string> = {
  capital: "Столица",
  city: "Город",
  port: "Порт",
  airport: "Аэропорт",
  "military-base": "Военный объект",
  "naval-base": "Военно-морская база",
  "strategic-site": "Стратегический объект",
  "military-range": "Военный полигон",
};

const CONFIDENCE_COLORS = {
  high: "#5bd4c8",
  medium: "#f5c85b",
  low: "#e56b68",
} as const;

const CONFIDENCE_LABELS: Record<string, string> = {
  high: "высокая",
  medium: "средняя",
  low: "низкая",
};

export function StrategicObjectPopup({ object, longitude, latitude, onCountryClick, onClose }: StrategicObjectPopupProps) {
  if (!object) return null;
  const anchor: LngLatLike = [longitude, latitude];
  const canOpenCountry = object.isoCode !== "UNK" && object.isoCode.length === 3;

  return (
    <Popup
      longitude={anchor[0]}
      latitude={anchor[1]}
      anchor="bottom"
      offset={[0, 8] as [number, number]}
      closeOnClick={false}
      closeButton
      onClose={onClose}
      maxWidth="300px"
      className="strategic-object-popup"
    >
      <div className="min-w-[230px] max-w-[270px] font-mono text-[10px] text-slate-200">
        <div className="mb-2 flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold uppercase tracking-wider text-cyan-100">{object.name}</div>
            <div className="mt-1 text-[9px] uppercase tracking-[0.14em] text-cyan-300/70">{TYPE_LABELS[object.type]}</div>
          </div>
          <span className="shrink-0 rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider" style={{ borderColor: CONFIDENCE_COLORS[object.confidence], color: CONFIDENCE_COLORS[object.confidence] }}>
            {CONFIDENCE_LABELS[object.confidence] ?? object.confidence}
          </span>
        </div>
        <div className="space-y-1.5 border-t border-white/10 pt-2 text-white/60">
          {object.designation && <div><span className="text-white/35">ОБОЗН. </span>{object.designation}</div>}
          {object.operator && <div><span className="text-white/35">ОПЕРАТОР </span>{object.operator}</div>}
          <div><span className="text-white/35">СТРАНА </span>{object.isoCode}</div>
          <div><span className="text-white/35">ИСТОЧНИК </span>{object.source}</div>
          <div><span className="text-white/35">ДАТА ИСТОЧНИКА </span>{object.sourceDate.slice(0, 10)}</div>
        </div>
        <div className="mt-2 border-t border-white/10 pt-2 text-[9px] leading-relaxed text-white/40">
          Запись из открытых источников. Отсутствие записи не означает отсутствие объекта.
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          {canOpenCountry && (
            <button type="button" onClick={() => onCountryClick(object.isoCode)} className="text-[9px] uppercase tracking-wider text-cyan-300 hover:text-cyan-100">
              Подробнее о стране
            </button>
          )}
          {object.sourceUrl && (
            <a href={object.sourceUrl} target="_blank" rel="noreferrer" className="ml-auto text-[9px] uppercase tracking-wider text-cyan-300 hover:text-cyan-100">
              Источник ↗
            </a>
          )}
        </div>
      </div>
    </Popup>
  );
}
