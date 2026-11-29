import { describe, expect, it } from 'vitest';

import { fromKilograms, grams, reps } from '../measures/units';
import type { LoggedSet } from '../records/sets';
import { change, sessionSeries, weeklyBodyweight, weeklyCounts, weeklyVolume, weighInDue } from './progress';

let n = 0;
function set(sessionId: string, date: string, kg: string, count: number, extra: Partial<LoggedSet> = {}): LoggedSet {
  n += 1;
  return {
    sessionId,
    performedOn: date,
    setIndex: n,
    weight: fromKilograms(kg),
    assistance: grams(0),
    reps: reps(count),
    rir: null,
    isWarmup: false,
    ...extra,
  };
}

describe('sessionSeries', () => {
  const history = [
    set('b', '2026-11-08', '22.5', 8),
    set('b', '2026-11-08', '22.5', 8),
    set('b', '2026-11-08', '22.5', 7),
    set('a', '2026-11-01', '20', 10),
    set('a', '2026-11-01', '20', 10),
    set('a', '2026-11-01', '15', 12, { isWarmup: true }),
  ];

  it('gives one point per session, oldest first, whatever the input order', () => {
    const series = sessionSeries(history);
    expect(series.map((p) => p.date)).toEqual(['2026-11-01', '2026-11-08']);
    expect(sessionSeries([...history].reverse())).toEqual(series);
  });

  it('reads the top load, reps and sets at it, in whole grams and reps', () => {
    const [, b] = sessionSeries(history);
    expect(b!.topLoad).toBe(fromKilograms('22.5'));
    expect(b!.repsAtTop).toBe(23);
    expect(b!.setsAtTop).toBe(3);
    expect(b!.bestRepsAtTop).toBe(8);
  });

  it('excludes warm-ups from volume and the top load', () => {
    const [a] = sessionSeries(history);
    expect(a!.volume).toBe(fromKilograms('400')); // 20×10 + 20×10, not the 15kg warm-up
    expect(a!.topLoad).toBe(fromKilograms('20'));
  });

  it('subtracts assistance from what was lifted', () => {
    const [p] = sessionSeries([set('x', '2026-11-01', '70', 8, { assistance: fromKilograms('30') })]);
    expect(p!.topLoad).toBe(fromKilograms('40'));
    expect(p!.volume).toBe(fromKilograms('320'));
  });

  it('a session of only warm-ups produces no point', () => {
    expect(sessionSeries([set('w', '2026-11-01', '10', 15, { isWarmup: true })])).toEqual([]);
  });

  it('one session is one point', () => {
    expect(sessionSeries([set('o', '2026-11-01', '50', 5)])).toHaveLength(1);
  });

  it('the best estimate uses the exact Epley integer rule', () => {
    const [p] = sessionSeries([set('e', '2026-11-01', '100', 10)]);
    expect(p!.bestE1rm).toBe(133_333);
  });

  it('the top load counts only sets at that load', () => {
    const [p] = sessionSeries([set('m', '2026-11-01', '60', 5), set('m', '2026-11-01', '50', 12)]);
    expect(p!.repsAtTop).toBe(5);
    expect(p!.setsAtTop).toBe(1);
  });
});

describe('change between sessions', () => {
  it('reports the load change', () => {
    const [a, b] = sessionSeries([set('a', '2026-11-01', '20', 10), set('b', '2026-11-08', '22.5', 8)]);
    expect(change(a!, b!)).toEqual({ load: 2500, repsAtSameLoad: null });
  });

  it('reports rep change only when the load held', () => {
    const [a, b] = sessionSeries([
      set('a', '2026-11-01', '22.5', 8),
      set('a', '2026-11-01', '22.5', 8),
      set('b', '2026-11-08', '22.5', 10),
      set('b', '2026-11-08', '22.5', 9),
    ]);
    expect(change(a!, b!)).toEqual({ load: 0, repsAtSameLoad: 3 });
  });
});

describe('weeklyVolume', () => {
  // 2026-11-23 is a Monday; "today" is Sunday 2026-11-29.
  const sets = [
    set('a', '2026-11-24', '100', 5), // this week: 500kg
    set('a', '2026-11-24', '50', 10, { isWarmup: true }), // ignored
    set('b', '2026-11-10', '20', 10), // two weeks ago: 200kg
    set('c', '2026-10-01', '100', 10), // outside a 4-week window
  ];

  it('covers exactly the requested weeks, oldest first, ending this week', () => {
    const weeks = weeklyVolume(sets, '2026-11-29', 4);
    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
  });

  it('keeps empty weeks as zero, so a gap shows as a gap', () => {
    const weeks = weeklyVolume(sets, '2026-11-29', 4);
    expect(weeks.map((w) => w.volume)).toEqual([0, fromKilograms('200'), 0, fromKilograms('500')]);
    expect(weeks.map((w) => w.workingSets)).toEqual([0, 1, 0, 1]);
  });

  it('rejects a nonsense window', () => {
    expect(() => weeklyVolume(sets, '2026-11-29', 0)).toThrow();
  });
});

describe('weeklyCounts', () => {
  it('counts items per week, oldest first, with empty weeks as zero', () => {
    const counts = weeklyCounts(['2026-11-24', '2026-11-26', '2026-11-10', '2026-09-01'], '2026-11-29', 3);
    expect(counts).toEqual([
      { weekStart: '2026-11-09', count: 1 },
      { weekStart: '2026-11-16', count: 0 },
      { weekStart: '2026-11-23', count: 2 },
    ]);
  });
});

describe('weeklyBodyweight()', () => {
  const r = (measuredOn: string, kg: number) => ({ measuredOn, weight: grams(kg * 1000) });

  it('one point per week, oldest first, with gaps left empty', () => {
    // 2026-11-30 is a Monday.
    const out = weeklyBodyweight([r('2026-11-16', 80), r('2026-11-30', 79)], '2026-12-02', 3);
    expect(out.map((w) => w.weekStart)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
    expect(out.map((w) => w.weight)).toEqual([80_000, null, 79_000]);
  });

  it('keeps the earliest reading of a week, the comparable weigh-in', () => {
    const out = weeklyBodyweight([r('2026-12-02', 78), r('2026-11-30', 79)], '2026-12-02', 1);
    expect(out[0]).toMatchObject({ weight: 79_000, measuredOn: '2026-11-30' });
  });

  it('ignores readings outside the window', () => {
    const out = weeklyBodyweight([r('2026-01-05', 90)], '2026-12-02', 2);
    expect(out.every((w) => w.weight === null)).toBe(true);
  });
});

describe('weighInDue()', () => {
  const r = (measuredOn: string) => ({ measuredOn, weight: grams(80_000) });
  it('due on Monday with nothing logged this week', () => {
    expect(weighInDue([r('2026-11-23')], '2026-11-30')).toBe(true);
  });
  it('not due once this week has a reading', () => {
    expect(weighInDue([r('2026-11-30')], '2026-12-03')).toBe(false);
  });
});
