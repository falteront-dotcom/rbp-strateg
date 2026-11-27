// Русские подписи для значений предметной модели.
// Значения в API и базе остаются латиницей — переводим только отображение.

const DATASET_STATUS: Record<string, string> = {
  OPERATIONAL: "В НОРМЕ",
  DEGRADED: "С ОГРАНИЧЕНИЯМИ",
  STALE: "УСТАРЕЛИ",
  FAILED: "СБОЙ",
};

const SIDES: Record<string, string> = {
  NATO: "НАТО",
  RUS: "РФ",
  CHINA: "КНР",
  UKR: "УКР",
  CSTO: "ОДКБ",
  NEUTRAL: "НЕЙТРАЛ",
};

const REGIONS: Record<string, string> = {
  NATO: "НАТО",
  BRICS: "БРИКС",
  CSTO: "ОДКБ",
  AUKUS: "АУКУС",
  Western: "Запад",
  "Non-Aligned": "Неприсоединённые",
  Eurasian: "Евразия",
  "Asia-Pacific": "АТР",
  Ukraine: "Украина",
};

const CONFIDENCE: Record<string, string> = {
  high: "высокая",
  medium: "средняя",
  low: "низкая",
};

const FORMATIONS: Record<string, string> = {
  AUTO: "АВТО",
  LINE: "ЛИНИЯ",
  WEDGE: "КЛИН",
  COLUMN: "КОЛОННА",
  DIAMOND: "РОМБ",
};

export function statusRu(status: string): string {
  return DATASET_STATUS[status] ?? status;
}

export function sideRu(side: string): string {
  return SIDES[side] ?? side;
}

export function regionRu(region: string): string {
  return REGIONS[region] ?? region;
}

export function confidenceRu(level: string): string {
  return CONFIDENCE[level] ?? level;
}

export function formationRu(formation: string): string {
  return FORMATIONS[formation] ?? formation;
}

/** Склонение существительного по числу: 1 страна, 3 страны, 66 стран. */
export function pluralRu(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
