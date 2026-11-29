import { describe, expect, it } from 'vitest';

import { paise, ZERO } from '../money/paise';
import { monthsCovered, progress } from './index';

describe('progress()', () => {
  it('saved ₹30,000 of a ₹50,000 goal: 60%, ₹20,000 to go', () => {
    const p = progress(paise(3_000_000), paise(5_000_000));
    expect(p.ratio).toBeCloseTo(0.6);
    expect(p.remaining).toBe(2_000_000);
    expect(p.reached).toBe(false);
  });
  it('past the goal: reached, nothing remaining, ratio not clamped', () => {
    const p = progress(paise(6_000_000), paise(5_000_000));
    expect(p).toMatchObject({ remaining: 0, reached: true });
    expect(p.ratio).toBeCloseTo(1.2);
  });
  it('spending more than earned is no progress, not negative progress', () => {
    const p = progress(paise(-100_000), paise(5_000_000));
    expect(p.ratio).toBe(0);
    expect(p.remaining).toBe(5_100_000);
  });
  it('rejects a negative target', () => {
    expect(() => progress(ZERO, paise(-1))).toThrow();
  });
});

describe('monthsCovered()', () => {
  it('₹1,50,000 against ₹30,000 a month is 5 months', () => {
    expect(monthsCovered(paise(15_000_000), [paise(3_000_000), paise(3_000_000)])).toBe(5);
  });
  it('rounds down to a tenth, never up', () => {
    // 100 / 30 = 3.33… → 3.3
    expect(monthsCovered(paise(10_000_000), [paise(3_000_000)])).toBe(3.3);
    // 59 / 30 = 1.97 → 1.9, not 2.0
    expect(monthsCovered(paise(5_900_000), [paise(3_000_000)])).toBe(1.9);
  });
  it('ignores months with nothing recorded', () => {
    expect(monthsCovered(paise(6_000_000), [ZERO, paise(2_000_000), ZERO])).toBe(3);
  });
  it('null with no spending to measure against; zero for an empty fund', () => {
    expect(monthsCovered(paise(100), [ZERO])).toBeNull();
    expect(monthsCovered(ZERO, [paise(100)])).toBe(0);
  });
});
