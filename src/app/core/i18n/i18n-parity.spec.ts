import ar from './ar.json';
import en from './en.json';

function keys(o: unknown, prefix = ''): string[] {
  if (typeof o !== 'object' || o === null) return [prefix];
  return Object.entries(o).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('i18n', () => {
  it('Arabic and English have the same keys', () => {
    const a = new Set(keys(ar));
    const e = new Set(keys(en));
    expect([...e].filter((k) => !a.has(k))).toEqual([]);
    expect([...a].filter((k) => !e.has(k))).toEqual([]);
  });

  it('placeholders match in both languages', () => {
    const lookup = (d: unknown, k: string) => k.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown>)[p], d) as string;
    const mismatched = keys(en).filter((k) => {
      const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
      return names(lookup(en, k)) !== names(lookup(ar, k));
    });
    expect(mismatched).toEqual([]);
  });
});
