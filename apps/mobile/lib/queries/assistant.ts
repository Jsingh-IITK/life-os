import { FinanceAssistant, type Router } from '@life-os/ai-core';
import { Postings } from '@life-os/finance-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useUserId } from '@/lib/auth/session';
import { localDateISO } from '@/lib/queries/fitness';
import { ledgerCaches, queryKeys } from '@/lib/queries/keys';
import { supabase } from '@/lib/supabase';

/**
 * The assistant, client side.
 *
 * 1. The Edge Function routes the message and says which engine applies.
 *    With Gemini enabled it returns the model's raw proposal; otherwise the
 *    deterministic stub runs here.
 * 2. Every proposal is validated by ai-core as untrusted input, then
 *    completed from the user's own data: past choices, default account
 *    (FinanceAssistant.completeDraft).
 * 3. The proposal and its validation outcome are logged (ai_action_logs).
 * 4. Nothing is saved until the user confirms; confirm_ai_draft then posts
 *    through the normal write path, atomically with the log.
 */

export type Engine = 'stub' | 'gemini';

export type AssistantReply =
  | { kind: 'draft'; logId: string; engine: Engine; model: string | null; draft: FinanceAssistant.CompletedDraft }
  | { kind: 'invalid'; engine: Engine; detail: string }
  | { kind: 'unsupported'; detail: string }
  | { kind: 'error'; detail: string };

interface FunctionReply {
  route?: Router.Route;
  engine?: Engine | null;
  model?: string;
  proposal?: unknown;
  error?: string;
  detail?: string;
}

const ROUTE_MESSAGES: Record<string, string> = {
  fitness: 'Logging workouts by message is not built yet. Use the Fitness tab for now.',
  mixed: 'That mentions both money and training. Send them as two messages.',
  refund:
    "That sounds like a refund. It's money back, not income, so it lowers that category's spending. Refunds can't be recorded by message yet: open the original expense and lower its amount, or tell me what the money was for.",
  unclear:
    'I can record money spent, received or moved, for example "lunch 250 upi", "salary 1.25 lakh credited" or "moved 10k to emergency fund".',
};

// ---------------------------------------------------------------------------
// What the assistant knows about the user: names and past choices only
// ---------------------------------------------------------------------------

export interface FinanceHistory {
  expenses: FinanceAssistant.PastExpense[];
  incomes: FinanceAssistant.PastIncome[];
  /** Card used for the most recent card purchase. */
  recentCardId: string | null;
}

type RawLeg = {
  ledger_account_id: string;
  ledger_accounts: { account_class: string } | { account_class: string }[] | null;
};

const classOf = (leg: RawLeg) => {
  const la = Array.isArray(leg.ledger_accounts) ? leg.ledger_accounts[0] : leg.ledger_accounts;
  return la?.account_class;
};

/**
 * Where income usually lands (F-40): the account with the most income
 * entries, the most recent winning a tie. Mirrors public.main_income_account.
 */
export function mainIncomeAccount(incomes: readonly FinanceAssistant.PastIncome[]): string | null {
  const tally = new Map<string, { count: number; latest: string }>();
  for (const i of incomes) {
    const t = tally.get(i.accountId) ?? { count: 0, latest: '' };
    tally.set(i.accountId, { count: t.count + 1, latest: i.date > t.latest ? i.date : t.latest });
  }
  let best: [string, { count: number; latest: string }] | null = null;
  for (const entry of tally) {
    if (!best || entry[1].count > best[1].count || (entry[1].count === best[1].count && entry[1].latest > best[1].latest)) {
      best = entry;
    }
  }
  return best?.[0] ?? null;
}

/**
 * The user's recent expenses and income: what they were and where they were
 * filed. Read-only, the user's own rows under RLS. It is how the assistant
 * learns "chai goes under Food & maid" without being told twice.
 */
export function useFinanceHistory() {
  const userId = useUserId();

  return useQuery({
    queryKey: queryKeys.expenseHistory(userId ?? 'anonymous'),
    enabled: userId !== null,
    queryFn: async (): Promise<FinanceHistory> => {
      const { data, error } = await supabase
        .from('transactions')
        .select('txn_date, type, merchant, description, postings ( ledger_account_id, ledger_accounts ( account_class ) )')
        .in('type', ['expense', 'cc_purchase', 'income'])
        .is('deleted_at', null)
        .order('txn_date', { ascending: false })
        .limit(400);
      if (error) throw new Error(error.message);

      let recentCardId: string | null = null;
      const expenses: FinanceAssistant.PastExpense[] = [];
      const incomes: FinanceAssistant.PastIncome[] = [];
      for (const row of data ?? []) {
        const legs = (row.postings ?? []) as unknown as RawLeg[];
        const merchant = (row.merchant as string | null) ?? null;
        const date = row.txn_date as string;
        if (row.type === 'income') {
          const source = legs.find((l) => classOf(l) === 'INCOME');
          const landed = legs.find((l) => classOf(l) === 'ASSET');
          if (source && landed) {
            incomes.push({ merchant, sourceId: source.ledger_account_id, accountId: landed.ledger_account_id, date });
          }
          continue;
        }
        const category = legs.find((l) => classOf(l) === 'EXPENSE');
        if (category) {
          expenses.push({
            merchant,
            description: (row.description as string | null) ?? null,
            categoryId: category.ledger_account_id,
            date,
          });
        }
        if (recentCardId === null && row.type === 'cc_purchase') {
          recentCardId = legs.find((l) => classOf(l) === 'LIABILITY')?.ledger_account_id ?? null;
        }
      }
      return { expenses, incomes, recentCardId };
    },
  });
}

/**
 * Income sources that can be recorded by message: the user's own, minus
 * those that are not lifestyle income (realized capital gains comes from the
 * investment engine, never from a message).
 */
export function useIncomeSources() {
  const userId = useUserId();

  return useQuery({
    queryKey: ['income-sources', userId ?? 'anonymous'],
    enabled: userId !== null,
    queryFn: async (): Promise<FinanceAssistant.CategoryRef[]> => {
      const { data, error } = await supabase
        .from('categories')
        .select('ledger_account_id, is_lifestyle, ledger_accounts!inner ( name, account_class, is_archived )')
        .eq('is_lifestyle', true)
        .eq('ledger_accounts.account_class', 'INCOME')
        .eq('ledger_accounts.is_archived', false);
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => {
        const la = (Array.isArray(row.ledger_accounts) ? row.ledger_accounts[0] : row.ledger_accounts) as { name: string };
        return { id: row.ledger_account_id as string, name: la.name };
      });
    },
  });
}

export interface AssistantContext {
  categories: readonly FinanceAssistant.CategoryRef[];
  incomeSources: readonly FinanceAssistant.CategoryRef[];
  /** Bank, cash and card accounts, with names and the default flag. */
  accounts: readonly (FinanceAssistant.NamedAccount & { isDefault: boolean; countsAsSavings?: boolean })[];
  history: FinanceHistory;
}

// ---------------------------------------------------------------------------
// Propose
// ---------------------------------------------------------------------------

export function useAssistantPropose(context: AssistantContext) {
  const userId = useUserId();

  return useMutation({
    mutationFn: async (text: string): Promise<AssistantReply> => {
      if (!userId) throw new Error('not signed in');
      const trimmed = text.trim();

      const { data, error } = await supabase.functions.invoke<FunctionReply>('assistant', {
        body: { text: trimmed },
      });
      if (error) return { kind: 'error', detail: 'The assistant is unavailable right now. Try again shortly.' };
      const reply = data ?? {};

      if (!reply.engine) {
        const key = reply.route?.module ?? (reply.route && 'reason' in reply.route ? reply.route.reason : 'unclear');
        return { kind: 'unsupported', detail: ROUTE_MESSAGES[key ?? 'unclear'] ?? ROUTE_MESSAGES.unclear! };
      }

      if (reply.engine === 'gemini' && reply.error) {
        return { kind: 'error', detail: 'The model could not read that. Try rephrasing, or add it manually.' };
      }

      const engine = reply.engine;
      const proposal =
        engine === 'gemini'
          ? reply.proposal
          : FinanceAssistant.stubFinanceProposal(trimmed, {
              categories: context.categories.map((c) => c.name),
              incomeSources: context.incomeSources.map((s) => s.name),
              accounts: context.accounts.map((a) => a.name),
              savingsAccounts: context.accounts.filter((a) => a.countsAsSavings).map((a) => a.name),
            });

      const result = FinanceAssistant.validateFinanceProposal(proposal, {
        categories: context.categories,
        incomeSources: context.incomeSources,
        accounts: context.accounts,
        today: localDateISO(),
      });

      const { data: log, error: logError } = await supabase
        .from('ai_action_logs')
        .insert({
          user_id: userId,
          module: 'finance',
          engine,
          model: engine === 'gemini' ? (reply.model ?? null) : null,
          input_text: trimmed,
          proposal: proposal ?? null,
          outcome: result.ok ? 'proposed' : 'invalid',
          invalid_reason: result.ok ? null : result.reason,
        })
        .select('id')
        .single();
      if (logError) throw new Error(logError.message);

      if (!result.ok) {
        return result.reason === 'unsupported'
          ? { kind: 'unsupported', detail: FinanceAssistant.isRefundMessage(trimmed) ? ROUTE_MESSAGES.refund! : ROUTE_MESSAGES.unclear! }
          : { kind: 'invalid', engine, detail: result.detail };
      }

      const draft = FinanceAssistant.completeDraft(result.draft, {
        categories: context.categories,
        incomeSources: context.incomeSources,
        history: context.history.expenses,
        incomes: context.history.incomes,
        accounts: context.accounts,
        recentCardId: context.history.recentCardId,
        incomeAccountId: mainIncomeAccount(context.history.incomes),
      });

      return {
        kind: 'draft',
        logId: log.id as string,
        engine,
        model: engine === 'gemini' ? (reply.model ?? null) : null,
        draft,
      };
    },
  });
}

// ---------------------------------------------------------------------------
// Confirm / dismiss
// ---------------------------------------------------------------------------

/** What the user settled on in the draft card; the draft's own picks are defaults. */
export type ConfirmedEntry =
  | { kind: 'expense'; categoryId: string; accountId: string; isCard: boolean }
  | { kind: 'income'; sourceId: string; toAccountId: string }
  | { kind: 'transfer'; fromAccountId: string; toAccountId: string }
  | { kind: 'card_payment'; fromAccountId: string; cardAccountId: string };

export interface ConfirmInput {
  logId: string;
  draft: FinanceAssistant.CompletedDraft;
  entry: ConfirmedEntry;
}

/** Turns a confirmed entry into the same TransactionInput manual entry uses. */
export function toTransactionInput(draft: FinanceAssistant.CompletedDraft, entry: ConfirmedEntry): Postings.TransactionInput {
  const amount = draft.amount;
  switch (entry.kind) {
    case 'expense':
      // A card purchase raises the liability; paying the card later settles
      // it without double-counting. Same rule as manual entry.
      return entry.isCard
        ? { type: 'cc_purchase', amount, categoryAccountId: entry.categoryId, cardAccountId: entry.accountId }
        : { type: 'expense', amount, categoryAccountId: entry.categoryId, paidFromAccountId: entry.accountId };
    case 'income':
      return { type: 'income', amount, incomeAccountId: entry.sourceId, depositedToAccountId: entry.toAccountId };
    case 'transfer':
      return { type: 'transfer', amount, fromAccountId: entry.fromAccountId, toAccountId: entry.toAccountId };
    case 'card_payment':
      return { type: 'cc_repayment', amount, cardAccountId: entry.cardAccountId, paidFromAccountId: entry.fromAccountId };
  }
}

export function useConfirmDraft() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({ logId, draft, entry }: ConfirmInput) => {
      const input = toTransactionInput(draft, entry);
      const legs = Postings.buildPostings(input);

      const { data, error } = await supabase.rpc('confirm_ai_draft', {
        p_log_id: logId,
        p_transaction: {
          txn_date: draft.date,
          type: input.type,
          description: draft.description,
          merchant: draft.merchant,
          // A payment method describes how something was paid for; it means
          // nothing on money received or moved.
          payment_method: entry.kind === 'expense' ? draft.paymentMethod : null,
          postings: Postings.toRpcPostings(legs),
        },
      });
      if (error) throw new Error(error.message);
      return data as string;
    },
    onSuccess: () => {
      if (!userId) return;
      for (const key of ledgerCaches(userId)) void client.invalidateQueries({ queryKey: key });
    },
  });
}

export function useDismissDraft() {
  return useMutation({
    mutationFn: async (logId: string) => {
      const { error } = await supabase
        .from('ai_action_logs')
        .update({ outcome: 'dismissed', decided_at: new Date().toISOString() })
        .eq('id', logId);
      if (error) throw new Error(error.message);
    },
  });
}
