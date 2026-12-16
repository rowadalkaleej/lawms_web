import { levelFor, loadSegments, num, percent, toneOf } from './kpi-format';
import { isoDay, periodFromParams, periodToParams } from './period-picker.component';
import { fileNameOf } from '../data/kpi.api';
import { complete } from '../task/scores-input.component';

const thresholds = { goodRatePercent: 80, warnRatePercent: 60 };

describe('kpi format', () => {
  it('formats numbers with Latin digits in both languages', () => {
    expect(num(12.345, 'ar')).toBe('12.3');
    expect(num(null, 'en')).toBe('—');
    expect(percent(85, 'ar')).toBe('85%');
    expect(percent(undefined, 'en')).toBe('—');
  });

  it('colours rates by the settings thresholds when there is no target', () => {
    const rate = { direction: 'higher' as const, unit: 'percent' as const, target: null, warnMargin: null };
    expect(toneOf(85, rate, thresholds)).toBe('good');
    expect(toneOf(70, rate, thresholds)).toBe('warn');
    expect(toneOf(40, rate, thresholds)).toBe('low');
    expect(toneOf(null, rate, thresholds)).toBe('na');
  });

  it('colours by the target and its margin when one is set (X3)', () => {
    const lower = { direction: 'lower' as const, unit: 'hours' as const, target: 24, warnMargin: 6 };
    expect(toneOf(20, lower, thresholds)).toBe('good');
    expect(toneOf(28, lower, thresholds)).toBe('warn');
    expect(toneOf(40, lower, thresholds)).toBe('low');
  });

  it('keeps neutral KPIs and non-rate values without a target neutral', () => {
    expect(toneOf(5, { direction: 'neutral', unit: 'count', target: 3, warnMargin: 1 }, thresholds)).toBe('neutral');
    expect(toneOf(5, { direction: 'lower', unit: 'hours', target: null, warnMargin: null }, thresholds)).toBe('neutral');
    expect(toneOf(5, undefined, thresholds)).toBe('neutral');
  });

  it('works out load levels and points', () => {
    expect(levelFor(30, 50, 100)).toBe('light');
    expect(levelFor(50, 50, 100)).toBe('moderate');
    expect(levelFor(100, 50, 100)).toBe('moderate');
    expect(levelFor(101, 50, 100)).toBe('high');
    expect(loadSegments({ simple: 2, moderate: 1, complex: 3 }).map((s) => s.points)).toEqual([2, 2, 9]);
  });
});

describe('kpi period', () => {
  it('reads presets and custom ranges from the URL', () => {
    expect(periodFromParams({})).toEqual({ preset: 'last_90' });
    expect(periodFromParams({ preset: 'this_year' })).toEqual({ preset: 'this_year' });
    expect(periodFromParams({ from: '2026-01-01', to: '2026-02-01', preset: 'last_30' })).toEqual({ preset: 'custom', from: '2026-01-01', to: '2026-02-01' });
    expect(periodFromParams({ from: '2026-01-01' }, 'last_30')).toEqual({ preset: 'last_30' });
  });

  it('writes the period back, clearing the other form', () => {
    expect(periodToParams({ preset: 'last_30' })).toEqual({ preset: 'last_30', from: null, to: null });
    expect(periodToParams({ preset: 'custom', from: '2026-01-01', to: '2026-02-01' })).toEqual({ preset: null, from: '2026-01-01', to: '2026-02-01' });
    expect(isoDay(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('kpi export', () => {
  it('reads the file name from Content-Disposition', () => {
    expect(fileNameOf(null)).toBeNull();
    expect(fileNameOf('attachment; filename="team.xlsx"')).toBe('team.xlsx');
    expect(fileNameOf(`attachment; filename=x.xlsx; filename*=UTF-8''%D8%A3%D8%AF%D8%A7%D8%A1.xlsx`)).toBe('أداء.xlsx');
  });
});

describe('evaluation scores', () => {
  it('is complete only with all five criteria between 1 and 5', () => {
    expect(complete(null)).toBe(false);
    expect(complete({ accuracy: 5, completeness: 4, timeliness: 3, professionalism: 2 })).toBe(false);
    expect(complete({ accuracy: 5, completeness: 4, timeliness: 3, professionalism: 2, responsiveness: 0 })).toBe(false);
    expect(complete({ accuracy: 5, completeness: 4, timeliness: 3, professionalism: 2, responsiveness: 1 })).toBe(true);
  });
});
