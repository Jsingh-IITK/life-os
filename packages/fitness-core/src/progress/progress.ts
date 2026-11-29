/**
 * Progress over time, as series ready to chart.
 *
 * Every figure is computed here, in whole grams and whole reps, so a chart
 * in the app only draws: it never sums, rounds or compares training data
 * itself. The rules are the same ones the records and the database views
 * use: warm-ups never count, a set with zero reps was not performed, and
 * assistance is subtracted from what was lifted.
 */

import { addDays, weekStart } from '../consistency/consistency';
import { type Grams, type Reps, grams, reps } from '../measures/units';
import {
  type IsoDate,
  type LoggedSet,
  chronological,
  effectiveLoad,
  estimatedOneRepMax,
  isWorkingSet,
} from '../records/sets';

export interface SessionPoint {
  readonly sessionId: string;
  readonly date: IsoDate;
  /** Heaviest effective load lifted for at least one rep. */
  readonly topLoad: Grams;
  /** Total reps across working sets at the top load. */
  readonly repsAtTop: Reps;
  /** Working sets done at the top load. */
  readonly setsAtTop: number;
  /** Best reps in a single set at the top load. */
  readonly bestRepsAtTop: Reps;
  /** Best Epley estimate in the session. An estimate: label it as one. */
  readonly bestE1rm: Grams;
  /** Σ load × reps over working sets. */
  readonly volume: Grams;
}

/**
 * One point per session that had working sets, oldest first. Sessions with
 * only warm-ups produce no point, so a chart never shows a zero that was
 * really "not performed".
 */
export function sessionSeries(history: readonly LoggedSet[]): SessionPoint[] {
  const bySession = new Map<string, LoggedSet[]>();
  for (const set of chronological(history.filter(isWorkingSet))) {
    const list = bySession.get(set.sessionId);
    if (list) list.push(set);
    else bySession.set(set.sessionId, [set]);
  }

  const points: SessionPoint[] = [];
  for (const [sessionId, sets] of bySession) {
    let top = 0;
    let volume = 0;
    let e1rm = 0;
    for (const s of sets) {
      const load = effectiveLoad(s);
      top = Math.max(top, load);
      volume += load * s.reps;
      e1rm = Math.max(e1rm, estimatedOneRepMax(load, s.reps));
    }
    const atTop = sets.filter((s) => effectiveLoad(s) === top);
    points.push({
      sessionId,
      date: sets[0]!.performedOn,
      topLoad: grams(top),
      repsAtTop: reps(atTop.reduce((n, s) => n + s.reps, 0)),
      setsAtTop: atTop.length,
      bestRepsAtTop: reps(Math.max(...atTop.map((s) => s.reps))),
      bestE1rm: grams(e1rm),
      volume: grams(volume),
    });
  }
  // Chronological input keeps first-seen order, but sort explicitly so the
  // contract holds even if two sessions share a date.
  return points.sort((a, b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));
}

export interface Change {
  /** Top load, last minus first, in grams. Signed. */
  readonly load: number;
  /**
   * Rep change at the top load. Only meaningful when the load is unchanged,
   * so it is null otherwise: "+3 reps" at a heavier weight would compare
   * different things.
   */
  readonly repsAtSameLoad: number | null;
}

/** How a session compares with an earlier one. Integer grams and reps only. */
export function change(from: SessionPoint, to: SessionPoint): Change {
  const load = to.topLoad - from.topLoad;
  return { load, repsAtSameLoad: load === 0 ? to.repsAtTop - from.repsAtTop : null };
}

export interface WeekVolume {
  /** Monday of the week. */
  readonly weekStart: IsoDate;
  readonly volume: Grams;
  readonly workingSets: number;
}

/**
 * Volume per week for the `weeks` weeks ending with the week of `today`,
 * oldest first. Weeks with nothing logged are present with zero volume, so
 * a gap reads as a gap rather than disappearing from the chart.
 */
export function weeklyVolume(sets: readonly LoggedSet[], today: IsoDate, weeks: number): WeekVolume[] {
  if (!Number.isInteger(weeks) || weeks < 1) throw new Error(`weeklyVolume: weeks must be a positive integer, received ${weeks}`);
  const last = weekStart(today);
  const starts = Array.from({ length: weeks }, (_, i) => addDays(last, -7 * (weeks - 1 - i)));
  const totals = new Map(starts.map((w) => [w, { volume: 0, workingSets: 0 }]));

  for (const s of sets) {
    if (!isWorkingSet(s)) continue;
    const bucket = totals.get(weekStart(s.performedOn));
    if (!bucket) continue; // outside the window
    bucket.volume += effectiveLoad(s) * s.reps;
    bucket.workingSets += 1;
  }

  return starts.map((w) => {
    const t = totals.get(w)!;
    return { weekStart: w, volume: grams(t.volume), workingSets: t.workingSets };
  });
}

export interface WeekCount {
  readonly weekStart: IsoDate;
  readonly count: number;
}

/**
 * How many dated items (sessions, conditioning) fall in each of the last
 * `weeks` weeks ending with the week of `today`, oldest first; empty weeks
 * are zero. Each item counts once, so pass one date per session.
 */
export function weeklyCounts(dates: readonly IsoDate[], today: IsoDate, weeks: number): WeekCount[] {
  if (!Number.isInteger(weeks) || weeks < 1) throw new Error(`weeklyCounts: weeks must be a positive integer, received ${weeks}`);
  const last = weekStart(today);
  const starts = Array.from({ length: weeks }, (_, i) => addDays(last, -7 * (weeks - 1 - i)));
  const counts = new Map(starts.map((w) => [w, 0]));
  for (const d of dates) {
    const w = weekStart(d);
    if (counts.has(w)) counts.set(w, counts.get(w)! + 1);
  }
  return starts.map((w) => ({ weekStart: w, count: counts.get(w)! }));
}

export interface BodyweightReading {
  readonly measuredOn: IsoDate;
  readonly weight: Grams;
}

export interface WeekBodyweight {
  readonly weekStart: IsoDate;
  /** The week's reading, or null if none was logged: a gap, never a guess. */
  readonly weight: Grams | null;
  readonly measuredOn: IsoDate | null;
}

/**
 * One bodyweight per week for the `weeks` weeks ending with the week of
 * `today`, oldest first. Weighed once a week (on Monday) is the plan, but a
 * reading on any day counts for its week; if a week has several, the
 * earliest is kept, since the Monday weigh-in is the comparable one.
 */
export function weeklyBodyweight(readings: readonly BodyweightReading[], today: IsoDate, weeks: number): WeekBodyweight[] {
  if (!Number.isInteger(weeks) || weeks < 1) throw new Error(`weeklyBodyweight: weeks must be a positive integer, received ${weeks}`);
  const last = weekStart(today);
  const starts = Array.from({ length: weeks }, (_, i) => addDays(last, -7 * (weeks - 1 - i)));
  const kept = new Map<IsoDate, BodyweightReading>();
  for (const r of readings) {
    const w = weekStart(r.measuredOn);
    if (!starts.includes(w)) continue;
    const current = kept.get(w);
    if (!current || r.measuredOn < current.measuredOn) kept.set(w, r);
  }
  return starts.map((w) => {
    const r = kept.get(w);
    return { weekStart: w, weight: r?.weight ?? null, measuredOn: r?.measuredOn ?? null };
  });
}

/** Whether this week's weigh-in is still to do: nothing logged since Monday. */
export function weighInDue(readings: readonly BodyweightReading[], today: IsoDate): boolean {
  const monday = weekStart(today);
  return !readings.some((r) => r.measuredOn >= monday && r.measuredOn <= today);
}
