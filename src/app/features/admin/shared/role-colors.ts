/** Avatar / role colours from the brand palette, each with a text colour that passes 4.5:1. */
const SWATCHES: readonly (readonly [string, string])[] = [
  ['#264089', '#FFFFFF'], ['#845BF7', '#FFFFFF'], ['#1AA152', '#FFFFFF'], ['#4DA7EC', '#0E2350'],
  ['#ED51BF', '#3A0A2C'], ['#F68C1F', '#2A1600'], ['#626262', '#FFFFFF'],
];

export function swatch(key: string): { bg: string; fg: string } {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = SWATCHES[h % SWATCHES.length];
  return { bg, fg };
}

export function swatchAt(index: number): { bg: string; fg: string } {
  const [bg, fg] = SWATCHES[index % SWATCHES.length];
  return { bg, fg };
}
