/**
 * Targets the user sets for themselves: a month's savings goal, the balance
 * an emergency fund should reach. The goal is the user's figure; the actual
 * comes from the ledger; this module only compares the two.
 */
import { MoneyError, ZERO, isPositive, subtract, sum, type Paise } from '../money/paise';

export interface GoalProgress {
  /** Actual over target, for drawing. 0 when there is no target. Not clamped. */
  ratio: number;
  /** What is still needed; zero once reached. */
  remaining: Paise;
  reached: boolean;
}

export function progress(actual: Paise, target: Paise): GoalProgress {
  if (target < 0) throw new MoneyError('progress(): target cannot be negative');
  const short = subtract(target, actual);
  return {
    ratio: target === 0 ? 0 : Math.max(0, actual) / target,
    remaining: isPositive(short) ? short : ZERO,
    reached: !isPositive(short),
  };
}

/**
 * How many months of spending a balance would cover, in tenths, rounded
 * down (never overstate a safety net): balance ÷ average monthly spend.
 * Months with no spending are left out of the average, since a month not yet
 * recorded is not a month that cost nothing. Null when there is no spending
 * to measure against.
 */
export function monthsCovered(balance: Paise, monthlyExpenses: readonly Paise[]): number | null {
  const months = monthlyExpenses.filter(isPositive);
  if (months.length === 0) return null;
  if (balance <= 0) return 0;
  const total = sum(months);
  // floor(balance / (total / n) × 10) / 10, kept in integers.
  const scaled = balance * 10 * months.length;
  if (!Number.isSafeInteger(scaled)) throw new MoneyError('monthsCovered(): balance too large');
  const tenths = Math.floor(scaled / total);
  return tenths / 10;
}
