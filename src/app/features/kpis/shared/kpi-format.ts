import { Lang } from '../../../core/i18n/language.service';
import { KpiDefinition, KpiDefinitions, KpiMedian, KpiRate, LoadLevel } from '../data/kpi.models';

export type Tone = 'good' | 'warn' | 'low' | 'na' | 'neutral';

const nf = (lang: Lang, digits = 0) =>
  new Intl.NumberFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export function num(value: number | null | undefined, lang: Lang, digits = 1): string {
  return value === null || value === undefined ? '—' : nf(lang, digits).format(value);
}

export function percent(value: number | null | undefined, lang: Lang): string {
  return value === null || value === undefined ? '—' : `${nf(lang).format(value)}%`;
}

/**
 * Colour of a value (03-design §10, X3): against the KPI's target when it has one (meets ⇒ good, within the
 * margin ⇒ warn), else the settings thresholds for rates. Neutral KPIs and values without a rule stay neutral.
 */
export function toneOf(value: number | null | undefined, def: Pick<KpiDefinition, 'direction' | 'unit' | 'target' | 'warnMargin'> | undefined,
  defs: Pick<KpiDefinitions, 'goodRatePercent' | 'warnRatePercent'> | null | undefined): Tone {
  if (value === null || value === undefined) return 'na';
  if (!def || def.direction === 'neutral') return 'neutral';
  if (def.target !== null && def.target !== undefined) {
    const margin = def.warnMargin ?? 0;
    const meets = def.direction === 'higher' ? value >= def.target : value <= def.target;
    if (meets) return 'good';
    const near = def.direction === 'higher' ? value >= def.target - margin : value <= def.target + margin;
    return near ? 'warn' : 'low';
  }
  if (def.unit !== 'percent' || !defs || def.direction !== 'higher') return 'neutral';
  return value >= defs.goodRatePercent ? 'good' : value >= defs.warnRatePercent ? 'warn' : 'low';
}

export function rateValue(r: KpiRate | null | undefined): number | null { return r?.value ?? null; }
export function medianValue(m: KpiMedian | null | undefined): number | null { return m?.median ?? null; }

export const LOAD_TONE: Record<LoadLevel, string> = { light: 'good', moderate: 'warn', high: 'low' };

/** Points of open tasks by complexity: weights 1 / 2 / 3 unless the settings say otherwise. */
export function loadSegments(c: { simple: number; moderate: number; complex: number }, w = { simple: 1, moderate: 2, complex: 3 }) {
  return [
    { key: 'simple', points: c.simple * w.simple, count: c.simple },
    { key: 'moderate', points: c.moderate * w.moderate, count: c.moderate },
    { key: 'complex', points: c.complex * w.complex, count: c.complex },
  ] as const;
}

/** Load level for a percent of capacity (03-design §7): light below, high above, moderate between. */
export function levelFor(percentOfCapacity: number, lightBelow: number, highAbove: number): LoadLevel {
  if (percentOfCapacity < lightBelow) return 'light';
  if (percentOfCapacity > highAbove) return 'high';
  return 'moderate';
}

/** "2026-11" → "Nov" / "نوفمبر". */
export function monthLabel(month: string, lang: Lang): string {
  const [y, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB', { month: 'short' }).format(new Date(y, (m || 1) - 1, 1));
}
