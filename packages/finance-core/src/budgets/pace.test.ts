import { describe, expect, it } from 'vitest';

import { paise, ZERO } from '../money/paise';
import { pace } from './pace';

const r = (n: number) => paise(n * 100);

describe('pace()', () => {
  it('₹15,000 spent by day 10 of 30 projects ₹45,000: on track for ₹50,000', () => {
    const p = pace({ spent: r(15000), planned: r(50000), dayOfMonth: 10, daysInMonth: 30 });
    expect(p.projected).toBe(r(45000));
    expect(p.status).toBe('on_track');
    // ₹35,000 over 21 days left (10th to 30th inclusive) = ₹1,666.66 → ₹1,666.66 floor in paise
    expect(p.daysLeft).toBe(21);
    expect(p.perDay).toBe(Math.floor(r(35000) / 21));
  });

  it('spending fast but not yet over: too_fast', () => {
    const p = pace({ spent: r(30000), planned: r(50000), dayOfMonth: 10, daysInMonth: 30 });
    expect(p.projected).toBe(r(90000));
    expect(p.status).toBe('too_fast');
  });

  it('already past the plan: over_budget, nothing left per day', () => {
    const p = pace({ spent: r(52000), planned: r(50000), dayOfMonth: 20, daysInMonth: 30 });
    expect(p.status).toBe('over_budget');
    expect(p.remaining).toBe(ZERO);
    expect(p.perDay).toBe(ZERO);
  });

  it('exactly on the plan is not over', () => {
    expect(pace({ spent: r(50000), planned: r(50000), dayOfMonth: 30, daysInMonth: 30 }).status).toBe('on_track');
  });

  it('last day: everything left is for today', () => {
    const p = pace({ spent: r(40000), planned: r(50000), dayOfMonth: 31, daysInMonth: 31 });
    expect(p.daysLeft).toBe(1);
    expect(p.perDay).toBe(r(10000));
  });

  it('nothing spent yet; no plan means no per-day figure', () => {
    expect(pace({ spent: ZERO, planned: r(1000), dayOfMonth: 1, daysInMonth: 30 }).projected).toBe(ZERO);
    const p = pace({ spent: r(100), planned: ZERO, dayOfMonth: 5, daysInMonth: 30 });
    expect(p.status).toBe('no_plan');
    expect(p.perDay).toBeNull();
  });

  it('rejects impossible days', () => {
    expect(() => pace({ spent: ZERO, planned: r(1), dayOfMonth: 0, daysInMonth: 30 })).toThrow();
    expect(() => pace({ spent: ZERO, planned: r(1), dayOfMonth: 31, daysInMonth: 30 })).toThrow();
  });
});
