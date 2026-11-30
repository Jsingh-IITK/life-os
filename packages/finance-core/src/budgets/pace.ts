/**
 * Spending pace: at the rate so far, where the month ends against the plan,
 * and what is left to spend per day. All integer paise.
 *
 * The projection is linear from spending to date. It is a guide, not a
 * forecast: rent on the 1st makes early-month pace look alarming, which is
 * why the status distinguishes "already over" from "spending fast".
 */
import { MoneyError, ZERO, isPositive, subtract, type Paise, paise } from '../money/paise';

export type PaceStatus = 'no_plan' | 'on_track' | 'too_fast' | 'over_budget';

export interface PaceInput {
  readonly spent: Paise;
  readonly planned: Paise;
  /** 1-based day of the month today, in the user's timezone. */
  readonly dayOfMonth: number;
  readonly daysInMonth: number;
}

export interface Pace {
  readonly status: PaceStatus;
  /** Spending to date scaled to the whole month, rounded down. */
  readonly projected: Paise;
  /** Planned minus spent; zero once over. */
  readonly remaining: Paise;
  /** Days left including today. */
  readonly daysLeft: number;
  /** Remaining spread over the days left, rounded down; null without a plan. */
  readonly perDay: Paise | null;
}

export function pace({ spent, planned, dayOfMonth, daysInMonth }: PaceInput): Pace {
  if (!Number.isInteger(daysInMonth) || daysInMonth < 28 || daysInMonth > 31) {
    throw new MoneyError(`pace(): daysInMonth must be 28–31, received ${daysInMonth}`);
  }
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > daysInMonth) {
    throw new MoneyError(`pace(): dayOfMonth must be 1–${daysInMonth}, received ${dayOfMonth}`);
  }
  const spentSoFar = spent > 0 ? spent : ZERO;
  const scaled = spentSoFar * daysInMonth;
  if (!Number.isSafeInteger(scaled)) throw new MoneyError('pace(): amount too large');
  const projected = paise(Math.floor(scaled / dayOfMonth));
  const daysLeft = daysInMonth - dayOfMonth + 1;

  if (!isPositive(planned)) {
    return { status: 'no_plan', projected, remaining: ZERO, daysLeft, perDay: null };
  }
  const left = subtract(planned, spentSoFar);
  const remaining = isPositive(left) ? left : ZERO;
  const status: PaceStatus = spentSoFar > planned ? 'over_budget' : projected > planned ? 'too_fast' : 'on_track';
  return { status, projected, remaining, daysLeft, perDay: paise(Math.floor(remaining / daysLeft)) };
}
