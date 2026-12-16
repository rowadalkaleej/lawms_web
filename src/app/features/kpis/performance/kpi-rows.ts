import { Lang } from '../../../core/i18n/language.service';
import { KpiDefinition, KpiDefinitions, KpiRate, PerformanceKpis } from '../data/kpi.models';
import { Tone, num, percent, toneOf } from '../shared/kpi-format';

/** One KPI of a person, ready to show: value text, raw value for the colour, base and the records link code. */
export interface KpiCell { code: string; value: number | null; text: string; tone: Tone; rate: KpiRate | null; base: number | null; few: boolean; }

type Getter = (k: PerformanceKpis) => { value: number | null; rate?: KpiRate; base?: number; few?: boolean };

const GET: Record<string, Getter> = {
  assigned: (k) => ({ value: k.assigned }),
  completed: (k) => ({ value: k.completed }),
  completion_rate: (k) => ({ value: k.completionRate.value, rate: k.completionRate }),
  on_time_rate: (k) => ({ value: k.onTimeRate.value, rate: k.onTimeRate }),
  overdue_now: (k) => ({ value: k.overdueNow }),
  completion_days: (k) => ({ value: k.completionDays.median, base: k.completionDays.base }),
  review_turnaround: (k) => ({ value: k.reviewTurnaroundHours.median, base: k.reviewTurnaroundHours.base }),
  first_pass_rate: (k) => ({ value: k.firstPassRate.value, rate: k.firstPassRate }),
  avg_rework: (k) => ({ value: k.avgRework }),
  routing_response: (k) => ({ value: k.routingResponseHours.median, base: k.routingResponseHours.base }),
  routing_on_time: (k) => ({ value: k.routingOnTimeRate.value, rate: k.routingOnTimeRate }),
  items_closed: (k) => ({ value: k.itemsClosed }),
  items_on_time: (k) => ({ value: k.itemsOnTimeRate.value, rate: k.itemsOnTimeRate }),
  effort_accuracy: (k) => ({ value: k.effortAccuracy.value, rate: k.effortAccuracy }),
  hours_logged: (k) => ({ value: k.hoursLogged }),
  quality: (k) => ({ value: k.quality.average ?? k.quality.median, base: k.quality.base }),
};

export const KNOWN_KPIS = Object.keys(GET);

export function formatKpi(def: Pick<KpiDefinition, 'unit'> | undefined, value: number | null, lang: Lang, t: (k: string, p?: Record<string, string | number>) => string): string {
  if (value === null || value === undefined) return t('kpi.na');
  switch (def?.unit) {
    case 'percent': return percent(value, lang);
    case 'days': return t('kpi.unit.days', { n: num(value, lang) });
    case 'hours': return t('kpi.unit.hours', { n: num(value, lang) });
    case 'score': return num(value, lang);
    default: return num(value, lang, 0);
  }
}

export function kpiCell(code: string, k: PerformanceKpis, defs: KpiDefinitions | null, lang: Lang, t: (k: string, p?: Record<string, string | number>) => string): KpiCell {
  const g = GET[code]?.(k) ?? { value: null };
  const def = defs?.kpis.find((d) => d.code === code);
  const few = g.rate?.fewRecords ?? (g.base !== undefined && defs ? g.base > 0 && g.base < defs.minRecords : false);
  return { code, value: g.value, text: formatKpi(def, g.value, lang, t), tone: toneOf(g.value, def, defs), rate: g.rate ?? null, base: g.rate?.base ?? g.base ?? null, few };
}

/** Name of a KPI in the current language, from the definitions (fallback: the code). */
export function kpiName(code: string, defs: KpiDefinitions | null, pick: (ar: string, en: string) => string): string {
  const d = defs?.kpis.find((x) => x.code === code);
  return d ? pick(d.nameAr, d.nameEn) : code;
}
