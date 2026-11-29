/**
 * Pixel scaling for charts. Presentation only: it maps values that the
 * engines already computed onto the screen and picks round gridline values.
 * It never derives a figure the user reads as data.
 */

/** A round step near range / count: 1, 2, 2.5 or 5 × a power of ten. */
function niceStep(range: number, count: number): number {
  const raw = range / Math.max(count, 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * power >= raw) return m * power;
  return 10 * power;
}

export interface Domain {
  lo: number;
  hi: number;
  ticks: number[];
}

/**
 * A domain covering the values with a little air, on round tick values.
 * `fromZero` anchors bars to a true zero baseline; lines may float so a
 * 20kg → 22.5kg climb is visible rather than flattened against zero.
 */
export function niceDomain(values: readonly number[], options: { fromZero?: boolean; ticks?: number } = {}): Domain {
  const { fromZero = false, ticks = 3 } = options;
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) return { lo: 0, hi: 1, ticks: [0, 1] };
  let min = fromZero ? 0 : Math.min(...finite);
  let max = Math.max(...finite);
  if (min === max) {
    // One value, or all equal: centre it in a sensible band.
    const pad = max === 0 ? 1 : Math.abs(max) * 0.1;
    min = fromZero ? 0 : min - pad;
    max = max + pad;
  }
  const step = niceStep(max - min, ticks);
  const lo = fromZero ? 0 : Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toFixed(6)));
  return { lo, hi, ticks: out };
}

export const scale = (value: number, domain: Domain, pixels: number) =>
  domain.hi === domain.lo ? pixels / 2 : ((value - domain.lo) / (domain.hi - domain.lo)) * pixels;

/** Up to `max` evenly spread indices, always including the first and last. */
export function spreadIndices(length: number, max: number): number[] {
  if (length <= max) return Array.from({ length }, (_, i) => i);
  const out = new Set<number>();
  for (let k = 0; k < max; k++) out.add(Math.round((k * (length - 1)) / (max - 1)));
  return [...out];
}

/** Pixels an x label needs at 11px: about 6.5px a character plus a gap. */
export function labelRoom(items: readonly { label: string }[]): number {
  const longest = items.reduce((n, i) => Math.max(n, i.label.length), 0);
  return Math.max(32, Math.round(longest * 6.5) + 20);
}
