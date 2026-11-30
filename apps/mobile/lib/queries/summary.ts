import { Money } from '@life-os/finance-core';
import { useQuery } from '@tanstack/react-query';

import { useUserId } from '@/lib/auth/session';
import { queryKeys } from '@/lib/queries/keys';
import { supabase } from '@/lib/supabase';

export interface MonthSummary {
  income: Money.Paise;
  expenses: Money.Paise;
  realizedGains: Money.Paise;
  transactionCount: number;
  /** Net money moved into the accounts marked as savings. Never spending. */
  saved: Money.Paise;
  /** Saved over income, or null when there was no income to measure against. */
  savingsRate: number | null;
  /** Income minus spending minus what was moved into savings: still free to use. */
  leftOver: Money.Paise;
}

const EMPTY: MonthSummary = {
  income: 0 as Money.Paise,
  expenses: 0 as Money.Paise,
  realizedGains: 0 as Money.Paise,
  transactionCount: 0,
  saved: 0 as Money.Paise,
  savingsRate: null,
  leftOver: 0 as Money.Paise,
};

/** This month's income and spending, aggregated in the database. */
export function useMonthSummary(month: string) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.monthSummary(userId ?? 'anonymous'), month],
    enabled: userId !== null,
    queryFn: async (): Promise<MonthSummary> => {
      const { data, error } = await supabase
        .from('month_summary')
        .select('income, expenses, realized_gains, transaction_count, to_savings')
        .eq('period_month', month)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) return EMPTY;

      const income = Money.fromDatabase(data.income as string | number);
      const expenses = Money.fromDatabase(data.expenses as string | number);
      const saved = Money.fromDatabase(data.to_savings as string | number);

      return {
        income,
        expenses,
        realizedGains: Money.fromDatabase(data.realized_gains as string | number),
        transactionCount: (data.transaction_count as number) ?? 0,
        saved,
        leftOver: Money.subtract(Money.subtract(income, expenses), saved),
        // Null rather than zero when there is no income: a savings rate of 0%
        // claims you saved nothing, which is a different statement from
        // having nothing to measure.
        savingsRate: Money.isPositive(income) ? saved / income : null,
      };
    },
  });
}

// ---------------------------------------------------------------------------
// Trends: months, and this month by category
// ---------------------------------------------------------------------------

export interface MonthPoint {
  /** First day of the month, YYYY-MM-01. */
  month: string;
  income: Money.Paise;
  expenses: Money.Paise;
}

/** The first day of the month `offset` months from `month` (YYYY-MM-01). */
export function shiftMonth(month: string, offset: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y!, m! - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * The last `months` months ending with `month`, oldest first, from the
 * month_summary view. Months with nothing recorded are present as zero, so
 * a quiet month shows as a gap rather than vanishing from the chart.
 */
export function useMonthSummaries(month: string, months = 6) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.monthSummary(userId ?? 'anonymous'), 'trend', month, months],
    enabled: userId !== null,
    queryFn: async (): Promise<MonthPoint[]> => {
      const start = shiftMonth(month, -(months - 1));
      const { data, error } = await supabase
        .from('month_summary')
        .select('period_month, income, expenses')
        .gte('period_month', start)
        .lte('period_month', month);
      if (error) throw new Error(error.message);

      const byMonth = new Map((data ?? []).map((r) => [r.period_month as string, r]));
      return Array.from({ length: months }, (_, i) => {
        const m = shiftMonth(month, -(months - 1) + i);
        const row = byMonth.get(m);
        return {
          month: m,
          income: row ? Money.fromDatabase(row.income as string | number) : Money.ZERO,
          expenses: row ? Money.fromDatabase(row.expenses as string | number) : Money.ZERO,
        };
      });
    },
  });
}

export interface CategorySpend {
  categoryId: string;
  name: string;
  amount: Money.Paise;
}

/**
 * This month's spending per category, every category (budget_status covers
 * only budgeted ones). Read from EXPENSE postings, so transfers, card
 * repayments and investments are excluded structurally; summed with
 * finance-core's Money.sum.
 */
export function useCategorySpend(month: string) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.monthSummary(userId ?? 'anonymous'), 'categories', month],
    enabled: userId !== null,
    queryFn: async (): Promise<CategorySpend[]> => {
      const next = shiftMonth(month, 1);
      const { data, error } = await supabase
        .from('postings')
        .select('amount, ledger_account_id, ledger_accounts!inner ( name, account_class ), transactions!inner ( txn_date, deleted_at )')
        .eq('ledger_accounts.account_class', 'EXPENSE')
        .gte('transactions.txn_date', month)
        .lt('transactions.txn_date', next)
        .is('transactions.deleted_at', null);
      if (error) throw new Error(error.message);

      type Raw = { amount: string | number; ledger_account_id: string; ledger_accounts: { name: string } | { name: string }[] };
      const groups = new Map<string, { name: string; amounts: Money.Paise[] }>();
      for (const row of (data ?? []) as unknown as Raw[]) {
        const la = Array.isArray(row.ledger_accounts) ? row.ledger_accounts[0]! : row.ledger_accounts;
        const g = groups.get(row.ledger_account_id) ?? { name: la.name, amounts: [] };
        // Expense legs are debit-positive; a refund credits the category.
        g.amounts.push(Money.fromDatabase(row.amount));
        groups.set(row.ledger_account_id, g);
      }
      return [...groups.entries()]
        .map(([categoryId, g]) => ({ categoryId, name: g.name, amount: Money.sum(g.amounts) }))
        .filter((c) => Money.isPositive(c.amount))
        .sort((a, b) => Money.compare(b.amount, a.amount));
    },
  });
}

// ---------------------------------------------------------------------------
// Net worth over time
// ---------------------------------------------------------------------------

export interface NetWorthPoint {
  month: string;
  netWorth: Money.Paise;
}

/**
 * Month-end net worth for the last `months` months up to `month`, oldest
 * first, from the net_worth_by_month view (derived from postings). Months
 * before the first transaction are left out rather than shown as zero.
 */
export function useNetWorthTrend(month: string, months = 6) {
  const userId = useUserId();

  return useQuery({
    // Under monthSummary, which every ledger write already invalidates.
    queryKey: [...queryKeys.monthSummary(userId ?? 'anonymous'), 'net-worth', month, months],
    enabled: userId !== null,
    queryFn: async (): Promise<NetWorthPoint[]> => {
      const { data, error } = await supabase
        .from('net_worth_by_month')
        .select('period_month, net_worth')
        .gte('period_month', shiftMonth(month, -(months - 1)))
        .lte('period_month', month)
        .order('period_month');
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => ({
        month: r.period_month as string,
        netWorth: Money.fromDatabase(r.net_worth as string | number),
      }));
    },
  });
}

// ---------------------------------------------------------------------------
// Spending per week (for the Monday recap)
// ---------------------------------------------------------------------------

/**
 * Spending in the week starting `weekStart` and in the week before it, from
 * EXPENSE postings by transaction date, summed in finance-core. Refunds credit
 * the category and so reduce the week's figure, as they do the month's.
 */
export function useWeekSpend(weekStart: string) {
  const userId = useUserId();

  return useQuery({
    queryKey: [...queryKeys.monthSummary(userId ?? 'anonymous'), 'week-spend', weekStart],
    enabled: userId !== null,
    queryFn: async (): Promise<{ thisWeek: Money.Paise; weekBefore: Money.Paise }> => {
      const day = (iso: string, n: number) => {
        const [y, m, d] = iso.split('-').map(Number);
        const t = new Date(y!, m! - 1, d! + n);
        return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      };
      const before = day(weekStart, -7);
      const end = day(weekStart, 7);
      const { data, error } = await supabase
        .from('postings')
        .select('amount, ledger_accounts!inner ( account_class ), transactions!inner ( txn_date, deleted_at )')
        .eq('ledger_accounts.account_class', 'EXPENSE')
        .gte('transactions.txn_date', before)
        .lt('transactions.txn_date', end)
        .is('transactions.deleted_at', null);
      if (error) throw new Error(error.message);

      type Raw = { amount: string | number; transactions: { txn_date: string } | { txn_date: string }[] };
      const thisWeek: Money.Paise[] = [];
      const weekBefore: Money.Paise[] = [];
      for (const row of (data ?? []) as unknown as Raw[]) {
        const t = Array.isArray(row.transactions) ? row.transactions[0]! : row.transactions;
        (t.txn_date >= weekStart ? thisWeek : weekBefore).push(Money.fromDatabase(row.amount));
      }
      return { thisWeek: Money.sum(thisWeek), weekBefore: Money.sum(weekBefore) };
    },
  });
}
