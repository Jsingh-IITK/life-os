import { Measures, Progression, Records } from '@life-os/fitness-core';

import { learnedStep } from '@/lib/queries/fitness';

/**
 * How sets read, everywhere: "22.5kg × 8, 8, 7 · 20kg × 10".
 *
 * Working sets only, grouped by consecutive load, using effective load
 * (weight minus assistance) so assisted work never reads as heavier than it
 * was. Display only; every figure comes from fitness-core.
 */
export function setsLine(sets: readonly Records.LoggedSet[]): string | null {
  const working = Records.chronological(sets.filter(Records.isWorkingSet));
  if (working.length === 0) return null;
  const groups: { load: string; reps: number[] }[] = [];
  for (const s of working) {
    const load = Measures.formatWeight(Records.effectiveLoad(s));
    const last = groups[groups.length - 1];
    if (last && last.load === load) last.reps.push(s.reps);
    else groups.push({ load, reps: [s.reps] });
  }
  return groups.map((g) => `${g.load} × ${g.reps.join(', ')}`).join(' · ');
}

/** Total working volume of some sets, in the user's terms. */
export function volumeOf(sets: readonly Records.LoggedSet[]): string {
  const working = sets.filter(Records.isWorkingSet);
  return Measures.formatVolume(
    Measures.totalVolume(working.map((s) => ({ weight: Records.effectiveLoad(s), reps: s.reps }))),
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Sat 28 Nov", plus the year when it is not this year. Local calendar date. */
export function dayLabel(iso: string, today: Date = new Date()): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(y, m - 1, d);
  const base = `${DAYS[date.getDay()]} ${d} ${MONTHS[m - 1]}`;
  return y === today.getFullYear() ? base : `${base} ${y}`;
}

export const ACTIVITY_LABELS: Record<string, string> = {
  boxing: 'Boxing',
  muay_thai: 'Muay Thai',
  kickboxing: 'Kickboxing',
  bjj: 'BJJ',
  wrestling: 'Wrestling',
  running: 'Running',
  other: 'Conditioning',
};

export interface PrescriptionLike {
  targetSets: number;
  repMin: number;
  repMax: number;
}

/**
 * What to lift next time, in words, from fitness-core's double progression.
 * The load step is learned from the user's own history; without one, the
 * change is described and no number is invented. Null with no history.
 */
export function nextTarget(prescription: PrescriptionLike, history: readonly Records.LoggedSet[]): string | null {
  const step = learnedStep(history);
  const suggestion = Progression.suggestNext(
    {
      targetSets: prescription.targetSets,
      repMin: Measures.reps(prescription.repMin),
      repMax: Measures.reps(prescription.repMax),
    },
    history,
    step ?? Measures.grams(1),
  );
  const range = prescription.repMin === prescription.repMax ? `${prescription.repMin}` : `${prescription.repMin}–${prescription.repMax}`;
  switch (suggestion.action) {
    case 'establish':
      return null;
    case 'increase':
      return step
        ? `Go up to ${Measures.formatWeight(suggestion.load)} × ${suggestion.targetReps}: you hit the top of the range on every set last time.`
        : `Add weight and aim for ${suggestion.targetReps} reps: you hit the top of the range on every set last time.`;
    case 'decrease':
      return step
        ? `Drop to ${Measures.formatWeight(suggestion.load)} × ${suggestion.targetReps}: two sessions below the range at this weight.`
        : 'Drop the weight a step: two sessions below the range at this weight.';
    case 'hold': {
      const at = Measures.formatWeight(suggestion.load);
      switch (suggestion.reason) {
        case 'too_few_sets':
          return `Stay at ${at} and complete all ${prescription.targetSets} sets of ${range} reps.`;
        case 'below_range_once':
          return `Stay at ${at} and aim for at least ${suggestion.targetReps} reps on every set.`;
        case 'building_reps':
          return `Stay at ${at} and aim for ${suggestion.targetReps} reps per set.`;
      }
    }
  }
}

/**
 * An estimate, shown to the nearest 0.1kg. Displaying 13.667kg would claim
 * a precision an Epley estimate does not have. Display only: the engine's
 * value stays exact. Integer arithmetic on grams, so no float drift.
 */
export function formatEstimate(estimate: number): string {
  const rounded = Math.round(estimate / 100) * 100;
  return Measures.formatWeight(Measures.grams(rounded));
}

/** "28 Nov": compact x-axis label for a calendar date. */
export function shortDay(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return m && d ? `${d} ${MONTHS[m - 1]}` : iso;
}

/** Axis and tooltip label for a weight in grams: "22.5kg". */
export const kg = (g: number) => Measures.formatWeight(Measures.grams(Math.max(0, Math.round(g))));

/** Axis and tooltip label for a volume in grams: "675kg" or "1.2t". */
export const volumeLabel = (g: number) => Measures.formatVolume(Measures.grams(Math.max(0, Math.round(g))));

/** One record in words, e.g. "Most reps at 22.5kg: 10 (was 8)". */
export function recordText(r: Records.NewRecord): string {
  switch (r.kind) {
    case 'heaviest':
      return `New heaviest: ${Measures.formatWeight(r.current.load)} (was ${Measures.formatWeight(r.previous)})`;
    case 'estimated_one_rep_max':
      return `New estimated 1RM: ${formatEstimate(r.current.estimate)} (Epley, an estimate)`;
    case 'session_volume':
      return `Most volume in a session: ${Measures.formatVolume(r.current.volume)}`;
    case 'reps_at_load':
      return `Most reps at ${Measures.formatWeight(r.current.load)}: ${r.current.reps} (was ${r.previous})`;
  }
}
