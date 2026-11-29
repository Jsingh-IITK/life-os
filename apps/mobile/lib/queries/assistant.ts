import { FinanceAssistant, type Router } from '@life-os/ai-core';
import { type Money, Postings } from '@life-os/finance-core';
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
 *    completed: category from the user's own history, account from their
 *    default (FinanceAssistant.completeDraft).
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
  unclear: 'I can record an expense, for example "spent 300 on lunch via UPI" or "chai pe 40 gaye".',
};

export interface ExpenseHistory {
  expenses: FinanceAssistant.PastExpense[];
  /** Card used for the most recent card purchase. */
  recentCardId: string | null;
}

type RawLeg = { ledger_account_id: string; ledger_accounts: { account_class: string } | { account_class: string }[] | null };

/**
 * The user's recent expenses: what they were (merchant, item) and where they
 * were filed. Read-only, the user's own rows under RLS; it is how the
 * assistant learns "chai goes under Food & maid" without being told twice.
 */
export function useExpenseHistory() {
  const userId = useUserId();

  return useQuery({
    queryKey: queryKeys.expenseHistory(userId ?? 'anonymous'),
    enabled: userId !== null,
    queryFn: async (): Promise<ExpenseHistory> => {
      const { data, error } = await supabase
        .from('transactions')
        .select('txn_date, type, merchant, description, postings ( ledger_account_id, ledger_accounts ( account_class ) )')
        .in('type', ['expense', 'cc_purchase'])
        .is('deleted_at', null)
        .order('txn_date', { ascending: false })
        .limit(300);
      if (error) throw new Error(error.message);

      const classOf = (leg: RawLeg) => {
        const la = Array.isArray(leg.ledger_accounts) ? leg.ledger_accounts[0] : leg.ledger_accounts;
        return la?.account_class;
      };

      let recentCardId: string | null = null;
      const expenses: FinanceAssistant.PastExpense[] = [];
      for (const row of data ?? []) {
        const legs = (row.postings ?? []) as unknown as RawLeg[];
        const category = legs.find((l) => classOf(l) === 'EXPENSE');
        if (category) {
          expenses.push({
            merchant: (row.merchant as string | null) ?? null,
            description: (row.description as string | null) ?? null,
            categoryId: category.ledger_account_id,
            date: row.txn_date as string,
          });
        }
        if (recentCardId === null && row.type === 'cc_purchase') {
          recentCardId = legs.find((l) => classOf(l) === 'LIABILITY')?.ledger_account_id ?? null;
        }
      }
      return { expenses, recentCardId };
    },
  });
}

export interface AssistantContext {
  categories: readonly FinanceAssistant.CategoryRef[];
  history: ExpenseHistory;
  accounts: readonly FinanceAssistant.AccountRef[];
}

export function useAssistantPropose(context: AssistantContext) {
  const { categories } = context;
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
          : FinanceAssistant.stubExpenseProposal(trimmed, categories.map((c) => c.name));

      const result = FinanceAssistant.validateExpenseProposal(proposal, {
        categories,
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
          ? { kind: 'unsupported', detail: ROUTE_MESSAGES.unclear! }
          : { kind: 'invalid', engine, detail: result.detail };
      }

      const draft = FinanceAssistant.completeDraft(result.draft, {
        categories,
        history: context.history.expenses,
        accounts: context.accounts,
        recentCardId: context.history.recentCardId,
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

export interface ConfirmInput {
  logId: string;
  draft: FinanceAssistant.CompletedDraft;
  categoryId: string;
  /** Asset account it was paid from, or the card it was charged to. */
  accountId: string;
  isCard: boolean;
}

export function useConfirmDraft() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({ logId, draft, categoryId, accountId, isCard }: ConfirmInput) => {
      const amount: Money.Paise = draft.amount;
      // A card purchase raises the liability; paying the card later settles
      // it without double-counting. Same rule as manual entry.
      const input: Postings.TransactionInput = isCard
        ? { type: 'cc_purchase', amount, categoryAccountId: categoryId, cardAccountId: accountId }
        : { type: 'expense', amount, categoryAccountId: categoryId, paidFromAccountId: accountId };
      const legs = Postings.buildPostings(input);

      const { data, error } = await supabase.rpc('confirm_ai_draft', {
        p_log_id: logId,
        p_transaction: {
          txn_date: draft.date,
          type: input.type,
          description: draft.description,
          merchant: draft.merchant,
          payment_method: draft.paymentMethod,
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
