import { Money, Postings } from '@life-os/finance-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ledgerCaches, queryKeys } from '@/lib/queries/keys';
import { useUserId } from '@/lib/auth/session';
import { supabase } from '@/lib/supabase';

export type AccountClass = 'ASSET' | 'LIABILITY' | 'INCOME' | 'EXPENSE' | 'EQUITY';

export interface LedgerAccount {
  id: string;
  name: string;
  accountClass: AccountClass;
  parentId: string | null;
  /** Money moved into this account counts as saved (assets only). */
  countsAsSavings?: boolean;
}

export interface AccountBalance extends LedgerAccount {
  /** Natural balance in paise: positive means the account holds what its class implies. */
  balance: Money.Paise;
}

/** Whether this user has completed onboarding — i.e. has a chart of accounts. */
export function useHasChartOfAccounts() {
  const userId = useUserId();

  return useQuery({
    queryKey: queryKeys.accounts(userId ?? 'anonymous'),
    enabled: userId !== null,
    queryFn: async (): Promise<LedgerAccount[]> => {
      const { data, error } = await supabase
        .from('ledger_accounts')
        .select('id, name, account_class, parent_id, counts_as_savings')
        .order('account_class')
        .order('name');

      if (error) throw new Error(error.message);

      return (data ?? []).map((row) => ({
        id: row.id as string,
        name: row.name as string,
        accountClass: row.account_class as AccountClass,
        parentId: (row.parent_id as string | null) ?? null,
        countsAsSavings: (row.counts_as_savings as boolean) ?? false,
      }));
    },
  });
}

/**
 * Balances, read from the account_balances view.
 *
 * The view derives every figure from postings, so there is no stored balance
 * that could disagree with the ledger. Amounts arrive as BIGINT — returned by
 * the client as a string or number — and go through Money.fromDatabase, which
 * rejects anything that would lose precision as a JS number.
 */
export function useAccountBalances() {
  const userId = useUserId();

  return useQuery({
    queryKey: queryKeys.balances(userId ?? 'anonymous'),
    enabled: userId !== null,
    queryFn: async (): Promise<AccountBalance[]> => {
      const { data, error } = await supabase
        .from('account_balances')
        .select('ledger_account_id, name, account_class, parent_id, natural_balance');

      if (error) throw new Error(error.message);

      return (data ?? []).map((row) => ({
        id: row.ledger_account_id as string,
        name: row.name as string,
        accountClass: row.account_class as AccountClass,
        parentId: (row.parent_id as string | null) ?? null,
        balance: Money.fromDatabase((row.natural_balance ?? 0) as string | number),
      }));
    },
  });
}

/** Sum of balances for one account class. */
export function totalFor(balances: readonly AccountBalance[], cls: AccountClass): Money.Paise {
  return Money.sum(balances.filter((b) => b.accountClass === cls).map((b) => b.balance));
}

/**
 * Net worth: assets minus liabilities.
 *
 * Both are natural balances, so a liability with money owed is positive and
 * must be subtracted. Summing raw posting amounts instead would silently get
 * the sign wrong.
 */
export function netWorth(balances: readonly AccountBalance[]): Money.Paise {
  return Money.subtract(totalFor(balances, 'ASSET'), totalFor(balances, 'LIABILITY'));
}

export interface OnboardOptions {
  bankName?: string;
  withCard?: boolean;
  withCash?: boolean;
  withInvestments?: boolean;
}

/** Builds the starting chart of accounts via the onboard_finance RPC. */
export function useOnboard() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async (options: OnboardOptions) => {
      const { data, error } = await supabase.rpc('onboard_finance', {
        payload: {
          bank_name: options.bankName ?? 'Savings account',
          with_card: options.withCard ?? true,
          with_cash: options.withCash ?? false,
          with_investments: options.withInvestments ?? true,
        },
      });

      if (error) throw new Error(error.message);
      return data as { accounts_created: number; bank_account_id: string };
    },
    onSuccess: () => {
      if (!userId) return;
      // Both caches are now wrong: accounts exist and balances are derived
      // from them.
      void client.invalidateQueries({ queryKey: queryKeys.accounts(userId) });
      void client.invalidateQueries({ queryKey: queryKeys.balances(userId) });
    },
  });
}

export interface NewAccountInput {
  name: string;
  accountClass: AccountClass;
  /** Only for ASSET/LIABILITY — the satellite row type. */
  accountType?: 'bank' | 'cash' | 'credit_card' | 'wallet' | 'other';
  designation?: 'general' | 'emergency_fund' | 'travel_fund' | 'goal' | 'other';
}

/** Creates an account and its metadata row. */
export function useCreateAccount() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async (input: NewAccountInput) => {
      if (!userId) throw new Error('not signed in');

      const { data, error } = await supabase
        .from('ledger_accounts')
        .insert({ user_id: userId, account_class: input.accountClass, name: input.name.trim() })
        .select('id')
        .single();
      if (error) throw new Error(error.message);

      const id = data.id as string;

      if (input.accountClass === 'ASSET' || input.accountClass === 'LIABILITY') {
        const { error: satelliteError } = await supabase.from('financial_accounts').insert({
          ledger_account_id: id,
          user_id: userId,
          account_type:
            input.accountType ?? (input.accountClass === 'LIABILITY' ? 'credit_card' : 'bank'),
          designation: input.designation ?? 'general',
        });
        if (satelliteError) throw new Error(satelliteError.message);
      } else if (input.accountClass === 'EXPENSE' || input.accountClass === 'INCOME') {
        const { error: satelliteError } = await supabase
          .from('categories')
          .insert({ ledger_account_id: id, user_id: userId });
        if (satelliteError) throw new Error(satelliteError.message);
      }

      return id;
    },
    onSuccess: () => {
      if (!userId) return;
      for (const key of ledgerCaches(userId)) void client.invalidateQueries({ queryKey: key });
    },
  });
}

export function useRenameAccount() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { error } = await supabase
        .from('ledger_accounts')
        .update({ name: name.trim() })
        .eq('id', id);
      if (error) throw new Error(error.message);
      return id;
    },
    onSuccess: () => {
      if (!userId) return;
      for (const key of ledgerCaches(userId)) void client.invalidateQueries({ queryKey: key });
    },
  });
}

/**
 * Archives rather than deletes.
 *
 * An account with postings cannot be deleted — the foreign key refuses it,
 * correctly, because removing it would silently change historical balances.
 * Archiving hides it from pickers while leaving history intact.
 */
export function useArchiveAccount() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const { error } = await supabase
        .from('ledger_accounts')
        .update({ is_archived: archived })
        .eq('id', id);
      if (error) throw new Error(error.message);
      return id;
    },
    onSuccess: () => {
      if (!userId) return;
      for (const key of ledgerCaches(userId)) void client.invalidateQueries({ queryKey: key });
    },
  });
}

/**
 * Records a starting balance.
 *
 * Posted against opening-balance equity, which is what lets a balance exist
 * from before you started tracking without inventing income to explain it.
 * A liability takes a negative amount: you owe it.
 */
export function useSetOpeningBalance() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({
      accountId,
      amount,
      date,
    }: {
      accountId: string;
      amount: Money.Paise;
      date: string;
    }) => {
      if (!userId) throw new Error('not signed in');

      const { data: equity, error: equityError } = await supabase
        .from('ledger_accounts')
        .select('id')
        .eq('account_class', 'EQUITY')
        .limit(1)
        .single();
      if (equityError) throw new Error(`No opening-balance account found: ${equityError.message}`);

      const legs = Postings.buildPostings({
        type: 'opening_balance',
        amount,
        accountId,
        equityAccountId: equity.id as string,
      });

      const { error } = await supabase.rpc('post_transaction', {
        payload: {
          txn_date: date,
          type: 'opening_balance',
          description: 'Opening balance',
          postings: Postings.toRpcPostings(legs),
        },
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      if (!userId) return;
      for (const key of ledgerCaches(userId)) void client.invalidateQueries({ queryKey: key });
    },
  });
}

// ---------------------------------------------------------------------------
// Payment accounts and the default
// ---------------------------------------------------------------------------

/** An account money is paid from: a bank or cash account, or a card. */
export interface PaymentAccount {
  id: string;
  name: string;
  kind: 'asset' | 'card';
  isDefault: boolean;
}

export function usePaymentAccounts() {
  const userId = useUserId();

  return useQuery({
    queryKey: queryKeys.paymentAccounts(userId ?? 'anonymous'),
    enabled: userId !== null,
    queryFn: async (): Promise<PaymentAccount[]> => {
      const { data, error } = await supabase
        .from('financial_accounts')
        .select('ledger_account_id, is_default, ledger_accounts!inner ( name, account_class, is_archived )')
        .eq('ledger_accounts.is_archived', false);
      if (error) throw new Error(error.message);

      return (data ?? [])
        .map((row) => {
          const la = (Array.isArray(row.ledger_accounts) ? row.ledger_accounts[0] : row.ledger_accounts) as {
            name: string;
            account_class: AccountClass;
          };
          return {
            id: row.ledger_account_id as string,
            name: la.name,
            kind: la.account_class === 'LIABILITY' ? ('card' as const) : ('asset' as const),
            isDefault: row.is_default as boolean,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    },
  });
}

/** Makes one payment account the default, atomically (set_default_account). */
export function useSetDefaultAccount() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async (ledgerAccountId: string) => {
      const { error } = await supabase.rpc('set_default_account', { p_ledger_account_id: ledgerAccountId });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      if (userId) void client.invalidateQueries({ queryKey: queryKeys.paymentAccounts(userId) });
    },
  });
}

export interface EmergencyFund {
  accountId: string;
  name: string;
  /** The designated account's balance: the fund is that money, not extra money. */
  balance: Money.Paise;
  target: Money.Paise | null;
}

/** The account the user marked as their emergency fund, or null. */
export function useEmergencyFund() {
  const userId = useUserId();

  return useQuery({
    // Under the balances key, so every ledger write refreshes it.
    queryKey: [...queryKeys.balances(userId ?? 'anonymous'), 'emergency-fund'],
    enabled: userId !== null,
    queryFn: async (): Promise<EmergencyFund | null> => {
      const { data, error } = await supabase
        .from('financial_accounts')
        .select('ledger_account_id, target')
        .eq('designation', 'emergency_fund')
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;

      const { data: bal, error: balError } = await supabase
        .from('account_balances')
        .select('name, natural_balance')
        .eq('ledger_account_id', data.ledger_account_id)
        .single();
      if (balError) throw new Error(balError.message);

      return {
        accountId: data.ledger_account_id as string,
        name: bal.name as string,
        balance: Money.fromDatabase((bal.natural_balance ?? 0) as string | number),
        target: data.target === null ? null : Money.fromDatabase(data.target as string | number),
      };
    },
  });
}

/** Marks an account as the emergency fund with its target (set_emergency_fund). */
export function useSetEmergencyFund() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async (input: { accountId: string; target: Money.Paise | null }) => {
      const { error } = await supabase.rpc('set_emergency_fund', {
        p_ledger_account_id: input.accountId,
        p_target: input.target,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      if (userId) void client.invalidateQueries({ queryKey: queryKeys.balances(userId) });
    },
  });
}

/** Marks an asset account as savings, or not: money moved into it counts as saved. */
export function useSetCountsAsSavings() {
  const client = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase.from('ledger_accounts').update({ counts_as_savings: value }).eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      if (!userId) return;
      for (const key of ledgerCaches(userId)) void client.invalidateQueries({ queryKey: key });
    },
  });
}
