/**
 * Validation of a finance proposal from a model or the stub.
 *
 * The proposal is untrusted input. Nothing in it is believed until checked
 * here: the amount is parsed by finance-core (the model never supplies a
 * computed figure), every category, source and account must be one of the
 * user's own, the payment method is kept only if it is a known value, and
 * dates are resolved against the user's today by code. What cannot be
 * resolved is left empty for completeDraft or the user, never guessed here.
 */

import { Money } from '@life-os/finance-core';

import { PAYMENT_METHODS, type PaymentMethod } from './proposal';

export interface CategoryRef {
  readonly id: string;
  readonly name: string;
}

export interface NamedAccount {
  readonly id: string;
  readonly name: string;
  readonly kind: 'asset' | 'card';
}

export type DraftWarning =
  | 'date_assumed_today'
  | 'future_date'
  | 'category_not_recognised'
  | 'payment_method_not_recognised'
  | 'account_not_recognised'
  | 'same_account';

interface BaseDraft {
  readonly amount: Money.Paise;
  /** The amount text the draft came from, shown beside the parsed figure. */
  readonly amountText: string;
  readonly date: string;
  readonly merchant: string | null;
  readonly description: string | null;
  readonly paymentMethod: PaymentMethod | null;
  readonly warnings: readonly DraftWarning[];
}

export interface ExpenseDraft extends BaseDraft {
  readonly kind: 'expense';
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  /** The account or card named in the message, if any (F-49). */
  readonly accountId?: string | null;
  /** Fields the user must supply before this can be saved. */
  readonly missing: readonly 'category'[];
}

export interface IncomeDraft extends BaseDraft {
  readonly kind: 'income';
  readonly sourceId: string | null;
  /** Where the money landed, if named. */
  readonly toAccountId: string | null;
}

export interface TransferDraft extends BaseDraft {
  readonly kind: 'transfer';
  readonly fromAccountId: string | null;
  readonly toAccountId: string | null;
}

export interface CardPaymentDraft extends BaseDraft {
  readonly kind: 'card_payment';
  readonly fromAccountId: string | null;
  readonly cardAccountId: string | null;
}

export type FinanceDraft = ExpenseDraft | IncomeDraft | TransferDraft | CardPaymentDraft;

export type ValidationResult<D = FinanceDraft> =
  | { readonly ok: true; readonly draft: D }
  | {
      readonly ok: false;
      readonly reason: 'unsupported' | 'malformed' | 'no_amount' | 'bad_amount' | 'bad_date';
      readonly detail: string;
    };

export interface ValidationContext {
  readonly categories: readonly CategoryRef[];
  readonly incomeSources?: readonly CategoryRef[];
  readonly accounts?: readonly NamedAccount[];
  readonly today: string;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isRealDate(iso: string): boolean {
  const m = DATE.exec(iso);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

function previousDay(iso: string): string {
  const m = DATE.exec(iso)!;
  const t = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Trims, strips control characters and bounds length; empty becomes null. */
function cleanText(value: unknown, max = 80): string | null {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length === 0 ? null : cleaned.slice(0, max);
}

function byName<T extends { name: string }>(list: readonly T[], value: unknown): T | null {
  if (typeof value !== 'string') return null;
  const wanted = value.trim().toLowerCase();
  return list.find((x) => x.name.trim().toLowerCase() === wanted) ?? null;
}

const INTENT_KIND = {
  record_expense: 'expense',
  record_income: 'income',
  record_transfer: 'transfer',
  record_card_payment: 'card_payment',
} as const;

export function validateFinanceProposal(raw: unknown, context: ValidationContext): ValidationResult {
  if (!isRealDate(context.today)) {
    throw new Error(`validateFinanceProposal: today must be YYYY-MM-DD, received "${context.today}"`);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: 'malformed', detail: 'The proposal was not an object.' };
  }
  const p = raw as Record<string, unknown>;

  if (p.intent === 'unsupported') {
    return { ok: false, reason: 'unsupported', detail: 'That message does not describe money spent, received or moved.' };
  }
  const kind = INTENT_KIND[p.intent as keyof typeof INTENT_KIND];
  if (!kind) return { ok: false, reason: 'malformed', detail: 'The proposal had no known intent.' };

  const amountText = cleanText(p.amount_text, 40);
  if (amountText === null) return { ok: false, reason: 'no_amount', detail: 'How much was it?' };
  const parsed = Money.parseAmount(amountText);
  if (!parsed.ok) return { ok: false, reason: 'bad_amount', detail: parsed.reason };
  if (!Money.isPositive(parsed.amount)) {
    return { ok: false, reason: 'bad_amount', detail: 'The amount must be more than zero.' };
  }

  const warnings: DraftWarning[] = [];

  let date: string;
  if (p.date === null || p.date === undefined) {
    date = context.today;
    warnings.push('date_assumed_today');
  } else if (p.date === 'today') {
    date = context.today;
  } else if (p.date === 'yesterday') {
    date = previousDay(context.today);
  } else if (typeof p.date === 'string' && isRealDate(p.date)) {
    date = p.date;
  } else {
    return { ok: false, reason: 'bad_date', detail: `"${String(p.date)}" is not a date I can use.` };
  }
  if (date > context.today) warnings.push('future_date');

  let paymentMethod: PaymentMethod | null = null;
  if (p.payment_method !== null && p.payment_method !== undefined) {
    if ((PAYMENT_METHODS as readonly unknown[]).includes(p.payment_method)) {
      paymentMethod = p.payment_method as PaymentMethod;
    } else {
      warnings.push('payment_method_not_recognised');
    }
  }

  const accounts = context.accounts ?? [];
  const accountFor = (value: unknown, allowed: 'asset' | 'card' | 'any'): string | null => {
    if (value === null || value === undefined) return null;
    const hit = byName(accounts, value);
    if (!hit || (allowed !== 'any' && hit.kind !== allowed)) {
      warnings.push('account_not_recognised');
      return null;
    }
    return hit.id;
  };

  const base = {
    amount: parsed.amount,
    amountText,
    date,
    merchant: cleanText(p.merchant),
    description: cleanText(p.description),
    paymentMethod,
    warnings,
  };

  switch (kind) {
    case 'expense': {
      const category = byName(context.categories, p.category);
      if (typeof p.category === 'string' && !category) warnings.push('category_not_recognised');
      return {
        ok: true,
        draft: {
          ...base,
          kind,
          categoryId: category?.id ?? null,
          categoryName: category?.name ?? null,
          accountId: accountFor(p.from_account, 'any'),
          missing: category ? [] : ['category'],
        },
      };
    }
    case 'income': {
      const source = byName(context.incomeSources ?? [], p.category);
      if (typeof p.category === 'string' && !source) warnings.push('category_not_recognised');
      return {
        ok: true,
        draft: { ...base, kind, sourceId: source?.id ?? null, toAccountId: accountFor(p.to_account, 'asset') },
      };
    }
    case 'transfer': {
      let fromAccountId = accountFor(p.from_account, 'asset');
      let toAccountId = accountFor(p.to_account, 'asset');
      if (fromAccountId !== null && fromAccountId === toAccountId) {
        warnings.push('same_account');
        fromAccountId = null;
        toAccountId = null;
      }
      return { ok: true, draft: { ...base, kind, fromAccountId, toAccountId } };
    }
    case 'card_payment':
      return {
        ok: true,
        draft: {
          ...base,
          kind,
          fromAccountId: accountFor(p.from_account, 'asset'),
          cardAccountId: accountFor(p.to_account, 'card'),
        },
      };
  }
}

/** First-version entry point: expenses only. Anything else is unsupported. */
export function validateExpenseProposal(raw: unknown, context: ValidationContext): ValidationResult<ExpenseDraft> {
  const result = validateFinanceProposal(raw, context);
  if (!result.ok) return result;
  if (result.draft.kind !== 'expense') {
    return { ok: false, reason: 'unsupported', detail: 'Only expenses are handled here.' };
  }
  return { ok: true, draft: result.draft };
}
