/**
 * Fills in what a validated draft did not say, so the user only has to
 * glance and save. Every pick records its source, so the screen can say why,
 * and the user can still change it before saving.
 *
 * Expense category: the user's past choice for this merchant or item (most
 * frequent, then most recent), else the proposal, else a catch-all.
 * Expense account: the card when the user said credit card (most recently
 * used, or the only one), nothing for cash, else the default account.
 * Income: source and account from what was said, else from where this
 * payer's or source's money landed before, else the only source and the
 * default bank account. Transfer and card payment: money leaves the default
 * bank account unless another was named.
 */

import type {
  CardPaymentDraft,
  ExpenseDraft,
  FinanceDraft,
  IncomeDraft,
  TransferDraft,
} from './validate';

export type CategorySource = 'history' | 'proposal' | 'fallback';
export type AccountSource = 'default' | 'recent_card' | 'only_card' | 'history' | 'proposal' | 'income_account';
export type SourceSource = 'proposal' | 'history' | 'only_one';

export interface PastExpense {
  readonly merchant: string | null;
  readonly description: string | null;
  readonly categoryId: string;
  /** YYYY-MM-DD; breaks frequency ties toward the most recent. */
  readonly date: string;
}

export interface PastIncome {
  readonly merchant: string | null;
  readonly sourceId: string;
  /** Asset account the money landed in. */
  readonly accountId: string;
  readonly date: string;
}

export interface AccountRef {
  readonly id: string;
  readonly kind: 'asset' | 'card';
  readonly isDefault: boolean;
}

export interface CompletedExpenseDraft extends ExpenseDraft {
  readonly categorySource: CategorySource | null;
  readonly accountId: string | null;
  readonly accountSource: AccountSource | null;
}

export interface CompletedIncomeDraft extends IncomeDraft {
  readonly sourceSource: SourceSource | null;
  readonly accountSource: AccountSource | null;
}

export interface CompletedTransferDraft extends TransferDraft {
  readonly fromSource: AccountSource | null;
}

export interface CompletedCardPaymentDraft extends CardPaymentDraft {
  readonly fromSource: AccountSource | null;
  readonly cardSource: AccountSource | null;
}

export type CompletedDraft =
  | CompletedExpenseDraft
  | CompletedIncomeDraft
  | CompletedTransferDraft
  | CompletedCardPaymentDraft;

export interface CompletionContext {
  readonly categories: readonly { id: string; name: string }[];
  /** Income sources the user records by message. */
  readonly incomeSources?: readonly { id: string; name: string }[];
  readonly history: readonly PastExpense[];
  readonly incomes?: readonly PastIncome[];
  readonly accounts: readonly AccountRef[];
  /** Card used most recently for a purchase, if any. */
  readonly recentCardId: string | null;
  /** The account income usually lands in (F-40), if known. */
  readonly incomeAccountId?: string | null;
}

/** Names that mean "everything else", best first. */
const CATCH_ALL = ['misc', 'other', 'general', 'buffer', 'uncategor'];

const norm = (s: string | null) => (s ?? '').trim().toLowerCase();

/** The value chosen most often for rows matching `key`; ties go to the most recent. */
function mostUsed<T extends { date: string }>(
  rows: readonly T[],
  matches: (row: T) => boolean,
  valueOf: (row: T) => string,
  valid: (value: string) => boolean,
): string | null {
  const tally = new Map<string, { count: number; latest: string }>();
  for (const row of rows) {
    if (!matches(row)) continue;
    const value = valueOf(row);
    if (!valid(value)) continue;
    const t = tally.get(value) ?? { count: 0, latest: '' };
    t.count += 1;
    if (row.date > t.latest) t.latest = row.date;
    tally.set(value, t);
  }
  let best: string | null = null;
  let bestT = { count: 0, latest: '' };
  for (const [value, t] of tally) {
    if (t.count > bestT.count || (t.count === bestT.count && t.latest > bestT.latest)) {
      best = value;
      bestT = t;
    }
  }
  return best;
}

function defaultAsset(accounts: readonly AccountRef[], excluding: string | null = null): string | null {
  return accounts.find((a) => a.kind === 'asset' && a.isDefault && a.id !== excluding)?.id ?? null;
}

function completeExpense(draft: ExpenseDraft, ctx: CompletionContext): CompletedExpenseDraft {
  const validIds = new Set(ctx.categories.map((c) => c.id));
  const nameOf = (id: string) => ctx.categories.find((c) => c.id === id)?.name ?? null;
  const learnedBy = (field: 'merchant' | 'description') => {
    const key = norm(draft[field]);
    if (!key) return null;
    return mostUsed(ctx.history, (h) => norm(h[field]) === key, (h) => h.categoryId, (id) => validIds.has(id));
  };

  let categoryId: string | null = null;
  let categorySource: CategorySource | null = null;
  const learned = learnedBy('merchant') ?? learnedBy('description');
  if (learned) {
    categoryId = learned;
    categorySource = 'history';
  } else if (draft.categoryId && validIds.has(draft.categoryId)) {
    categoryId = draft.categoryId;
    categorySource = 'proposal';
  } else {
    for (const word of CATCH_ALL) {
      const hit = ctx.categories.find((c) => c.name.toLowerCase().includes(word));
      if (hit) {
        categoryId = hit.id;
        categorySource = 'fallback';
        break;
      }
    }
  }

  const cards = ctx.accounts.filter((a) => a.kind === 'card');
  let accountId: string | null = null;
  let accountSource: AccountSource | null = null;
  if (draft.accountId && ctx.accounts.some((a) => a.id === draft.accountId)) {
    // F-49: the account or card named in the message.
    accountId = draft.accountId;
    accountSource = 'proposal';
  } else if (draft.paymentMethod === 'credit_card') {
    // The user said card. Use the card they use; with one card, that one.
    if (ctx.recentCardId && cards.some((c) => c.id === ctx.recentCardId)) {
      accountId = ctx.recentCardId;
      accountSource = 'recent_card';
    } else if (cards.length === 1) {
      accountId = cards[0]!.id;
      accountSource = 'only_card';
    }
  } else if (draft.paymentMethod !== 'cash') {
    // UPI, debit, bank transfer or not stated: the default account. Cash is
    // left to the user, so cash spending never reads as leaving the bank.
    // A default that is a card is used only when the user said nothing.
    const pick =
      draft.paymentMethod === null
        ? ctx.accounts.find((a) => a.isDefault)
        : ctx.accounts.find((a) => a.kind === 'asset' && a.isDefault);
    if (pick) {
      accountId = pick.id;
      accountSource = 'default';
    }
  }

  return {
    ...draft,
    categoryId,
    categoryName: categoryId ? nameOf(categoryId) : null,
    missing: categoryId ? [] : ['category'],
    categorySource,
    accountId,
    accountSource,
  };
}

function completeIncome(draft: IncomeDraft, ctx: CompletionContext): CompletedIncomeDraft {
  const sources = ctx.incomeSources ?? [];
  const incomes = ctx.incomes ?? [];
  const validSource = (id: string) => sources.some((s) => s.id === id);
  const validAsset = (id: string) => ctx.accounts.some((a) => a.id === id && a.kind === 'asset');
  const payer = norm(draft.merchant);

  let sourceId = draft.sourceId;
  let sourceSource: SourceSource | null = sourceId ? 'proposal' : null;
  if (!sourceId && payer) {
    sourceId = mostUsed(incomes, (r) => norm(r.merchant) === payer, (r) => r.sourceId, validSource);
    if (sourceId) sourceSource = 'history';
  }
  if (!sourceId && sources.length === 1) {
    sourceId = sources[0]!.id;
    sourceSource = 'only_one';
  }

  let toAccountId = draft.toAccountId;
  let accountSource: AccountSource | null = toAccountId ? 'proposal' : null;
  if (!toAccountId) {
    // Where this payer's, or this source's, money landed before.
    toAccountId =
      (payer ? mostUsed(incomes, (r) => norm(r.merchant) === payer, (r) => r.accountId, validAsset) : null) ??
      (sourceId ? mostUsed(incomes, (r) => r.sourceId === sourceId, (r) => r.accountId, validAsset) : null);
    if (toAccountId) accountSource = 'history';
  }
  if (!toAccountId) {
    toAccountId = defaultAsset(ctx.accounts);
    if (toAccountId) accountSource = 'default';
  }

  return { ...draft, sourceId, sourceSource, toAccountId, accountSource };
}

function completeTransfer(draft: TransferDraft, ctx: CompletionContext): CompletedTransferDraft {
  if (draft.fromAccountId) return { ...draft, fromSource: 'proposal' };
  // F-40: unnamed, money comes from where income lands, else the default.
  const income = ctx.incomeAccountId;
  if (income && income !== draft.toAccountId && ctx.accounts.some((a) => a.id === income && a.kind === 'asset')) {
    return { ...draft, fromAccountId: income, fromSource: 'income_account' };
  }
  const from = defaultAsset(ctx.accounts, draft.toAccountId);
  return { ...draft, fromAccountId: from, fromSource: from ? 'default' : null };
}

function completeCardPayment(draft: CardPaymentDraft, ctx: CompletionContext): CompletedCardPaymentDraft {
  const cards = ctx.accounts.filter((a) => a.kind === 'card');
  let cardAccountId = draft.cardAccountId;
  let cardSource: AccountSource | null = cardAccountId ? 'proposal' : null;
  if (!cardAccountId) {
    if (ctx.recentCardId && cards.some((c) => c.id === ctx.recentCardId)) {
      cardAccountId = ctx.recentCardId;
      cardSource = 'recent_card';
    } else if (cards.length === 1) {
      cardAccountId = cards[0]!.id;
      cardSource = 'only_card';
    }
  }
  if (draft.fromAccountId) return { ...draft, cardAccountId, cardSource, fromSource: 'proposal' };
  const from = defaultAsset(ctx.accounts);
  return { ...draft, cardAccountId, cardSource, fromAccountId: from, fromSource: from ? 'default' : null };
}

export function completeDraft(draft: ExpenseDraft, context: CompletionContext): CompletedExpenseDraft;
export function completeDraft(draft: FinanceDraft, context: CompletionContext): CompletedDraft;
export function completeDraft(draft: FinanceDraft, context: CompletionContext): CompletedDraft {
  switch (draft.kind) {
    case 'expense':
      return completeExpense(draft, context);
    case 'income':
      return completeIncome(draft, context);
    case 'transfer':
      return completeTransfer(draft, context);
    case 'card_payment':
      return completeCardPayment(draft, context);
  }
}
