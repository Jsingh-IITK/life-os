import { Money, type TransactionType } from '@life-os/finance-core';

/**
 * Display formatting shared by every screen. One formatter per concept, so a
 * date or a transaction reads the same on Home, Finance and History.
 */

/** Parses a YYYY-MM-DD calendar date as a local date (never via UTC). */
function parseLocalDate(iso: string): Date | null {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * "30 Nov", or "30 Nov 2025" when the year is not the current one.
 *
 * Built by hand rather than with Intl: Hermes ships a reduced ICU dataset,
 * so locale output differs between web and Android.
 */
export function formatDay(iso: string, today: Date = new Date()): string {
  const date = parseLocalDate(iso);
  if (!date) return iso;
  const base = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === today.getFullYear() ? base : `${base} ${date.getFullYear()}`;
}

/** True when the calendar date is after today in the device's timezone. */
export function isFutureDay(iso: string, today: Date = new Date()): boolean {
  const date = parseLocalDate(iso);
  if (!date) return false;
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return date.getTime() > startOfToday.getTime();
}

/** How each transaction type is named to the user. */
export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Income',
  expense: 'Expense',
  transfer: 'Transfer',
  cc_purchase: 'Card purchase',
  cc_repayment: 'Card repayment',
  investment_buy: 'Investment',
  investment_sell: 'Investment redemption',
  refund: 'Refund',
  adjustment: 'Adjustment',
  opening_balance: 'Opening balance',
};

interface ActivityLike {
  date: string;
  type: TransactionType;
  merchant: string | null;
  categoryName: string | null;
  amount: Money.Paise;
  direction: 'in' | 'out' | 'neutral';
}

export function transactionTitle(t: ActivityLike): string {
  return t.merchant || t.categoryName || TRANSACTION_TYPE_LABELS[t.type];
}

/**
 * The meta line: "Scheduled · 30 Nov · Opening balance · Stocks".
 *
 * The type is always named unless it is a plain expense, because an amount
 * without a type reads as money in or out when it may be neither. A future
 * date is labelled Scheduled so it never reads as something already done.
 */
export function transactionMeta(
  t: ActivityLike,
  options: { withDate?: boolean; today?: Date } = {},
): string {
  const { withDate = true, today = new Date() } = options;
  const title = transactionTitle(t);
  const parts: string[] = [];
  if (isFutureDay(t.date, today)) parts.push('Scheduled');
  if (withDate) parts.push(formatDay(t.date, today));
  const typeLabel = TRANSACTION_TYPE_LABELS[t.type];
  if (t.type !== 'expense' && typeLabel !== title) parts.push(typeLabel);
  if (t.categoryName && t.categoryName !== title) parts.push(t.categoryName);
  return parts.join(' · ');
}

/**
 * "+₹1,25,000" for money in, "−₹300" for money out, no sign for movements
 * that are neither earned nor spent (transfers, investments, opening balances).
 */
export function signedAmount(t: ActivityLike): string {
  const sign = t.direction === 'in' ? '+' : t.direction === 'out' ? '−' : '';
  return sign + Money.formatINR(t.amount);
}

export function amountTone(t: ActivityLike): 'success' | 'textPrimary' {
  return t.direction === 'in' ? 'success' : 'textPrimary';
}
