import { Money } from '@life-os/finance-core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { ColumnChart, DonutChart } from '@/components/charts';
import { MonthStepper } from '@/components/finance/MonthStepper';
import {
  Button,
  Card,
  ErrorState,
  Grid,
  ListRow,
  LoadingState,
  Metric,
  SampleNotice,
  Screen,
  SectionHead,
  Text,
} from '@/components/ui';
import { space } from '@/design/tokens';
import { amountTone, signedAmount, transactionMeta, transactionTitle } from '@/lib/format';
import { cardsToPay, useAccountBalances, useHasChartOfAccounts, useOnboard, type AccountBalance } from '@/lib/queries/accounts';
import { monthKey, useBudget } from '@/lib/queries/budgets';
import { useCategorySpend, useMonthSummaries, useMonthSummary, useNetWorthTrend } from '@/lib/queries/summary';
import { useTransactions } from '@/lib/queries/transactions';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1] ?? iso;
const inr = (paise: number) => Money.formatINR(Money.paise(Math.round(paise)));
const compact = (paise: number) => Money.formatCompactINR(Money.paise(Math.round(paise)));

/**
 * Finance at a glance: this month in four tiles, where the money went,
 * how months compare, then accounts and the latest entries. Every figure is
 * derived from the ledger; charts only draw them.
 */
export default function FinanceScreen() {
  const router = useRouter();
  const current = monthKey();
  // The month on show; ‹ › step back through past months.
  const [month, setMonth] = useState(current);
  const isCurrent = month === current;
  const when = isCurrent ? 'this month' : `in ${monthLabel(month)}`;
  const accounts = useHasChartOfAccounts();
  const balances = useAccountBalances();
  const summary = useMonthSummary(month);
  const trend = useMonthSummaries(month, 6);
  const worthTrend = useNetWorthTrend(month, 6);
  const categories = useCategorySpend(month);
  const budget = useBudget(month);
  const transactions = useTransactions(5);
  const onboard = useOnboard();

  const addAction = <Button pill label="＋ Add transaction" onPress={() => router.push('/transaction/new')} />;

  if (accounts.isPending) {
    return (
      <Screen eyebrow="FINANCE" title="Make your money make sense.">
        <LoadingState label="Loading your accounts…" />
      </Screen>
    );
  }
  if (accounts.isError) {
    return (
      <Screen eyebrow="FINANCE" title="Make your money make sense.">
        <ErrorState message={accounts.error.message} onRetry={() => void accounts.refetch()} />
      </Screen>
    );
  }

  // No chart of accounts yet: offer the one action that makes the rest possible.
  if ((accounts.data?.length ?? 0) === 0) {
    return (
      <Screen eyebrow="FINANCE" title="Make your money make sense.">
        <Card style={styles.setup}>
          <Text variant="sectionHeading">Set up your accounts</Text>
          <Text variant="secondary" color="textSecondary">
            A bank account, a card, investments and your spending categories. Every balance starts at zero.
          </Text>
          {onboard.isError ? (
            <Text variant="secondary" color="danger">
              {onboard.error.message}
            </Text>
          ) : null}
          <Button
            label={onboard.isPending ? 'Creating accounts…' : 'Create my accounts'}
            loading={onboard.isPending}
            onPress={() => onboard.mutate({ bankName: 'Savings account' })}
          />
        </Card>
      </Screen>
    );
  }

  const rows = balances.data ?? [];
  const s = summary.data;
  const months = trend.data ?? [];
  const plannedById = new Map((budget.data?.summary.allocations ?? []).map((a) => [a.categoryId, a.planned]));
  const totalPlanned = budget.data?.summary.totalPlanned;
  const hasBudget = (budget.data?.summary.allocations.length ?? 0) > 0;
  const spend = categories.data ?? [];

  const cashAccounts = rows
    .filter((r) => r.accountClass === 'ASSET' || r.accountClass === 'LIABILITY')
    .sort((a, b) => Money.compare(b.balance, a.balance));

  const nothingYet = s !== undefined && s.transactionCount === 0 && months.every((m) => Money.isZero(m.expenses));

  return (
    <Screen eyebrow="FINANCE" title="Make your money make sense." action={addAction}>
      {nothingYet ? <SampleNotice text="Your accounts are ready. Figures fill in as you record transactions." /> : null}

      <MonthStepper month={month} current={current} onChange={setMonth} />

      <Grid columns={5}>
        <Metric
          label={`Income ${when}`}
          value={s ? Money.formatINR(s.income) : '—'}
          trend={months.map((m) => m.income)}
        />
        <Metric
          label={`Spent ${when}`}
          value={s ? Money.formatINR(s.expenses) : '—'}
          footnote={hasBudget && totalPlanned !== undefined ? `of ${Money.formatINR(totalPlanned)} planned` : undefined}
          trend={months.map((m) => m.expenses)}
        />
        <Metric
          label={`Saved ${when}`}
          value={s ? Money.formatINR(s.saved) : '—'}
          // Saved = moved into the accounts marked ✓ Savings.
          footnote={s?.savingsRate == null ? undefined : `${Math.round(s.savingsRate * 100)}% of income`}
        />
        <Metric label={`Left ${when}`} value={s ? Money.formatINR(s.leftOver) : '—'} footnote="Income − spent − saved" />
        <Metric
          label={isCurrent ? 'Net worth' : `Net worth, end of ${monthLabel(month)}`}
          // From net_worth_by_month: accounts marked ✓ Savings. The
          // salary and spending accounts are never part of it.
          value={
            worthTrend.isSuccess
              ? Money.formatINR(worthTrend.data.length > 0 ? worthTrend.data[worthTrend.data.length - 1]!.netWorth : Money.paise(0))
              : '—'
          }
          trend={(worthTrend.data ?? []).map((p) => p.netWorth)}
          {...netWorthChange(worthTrend.data ?? [], when)}
          // F-41: savings only; what's owed on cards sits beside it, never hidden.
          footnote={
            balances.data && Money.isPositive(cardsToPay(balances.data))
              ? `Savings only · Cards to pay ${Money.formatINR(cardsToPay(balances.data))}`
              : 'Savings accounts only'
          }
        />
      </Grid>

      <Grid columns={2}>
        <Card style={styles.panel}>
          <SectionHead
            title={isCurrent ? 'This month by category' : `${monthLabel(month)} by category`}
            trailing={
              <Button
                label={hasBudget ? 'Budget →' : 'Set a budget →'}
                variant="ghost"
                size="small"
                onPress={() => router.push('/budget')}
              />
            }
          />
          {categories.isPending ? (
            <LoadingState label="Adding up…" />
          ) : spend.length === 0 ? (
            <Text variant="secondary" color="textSecondary" style={styles.empty}>
              No spending recorded {when}.
            </Text>
          ) : (
            <DonutChart
              slices={spend.map((c) => ({ label: c.name, value: c.amount, target: plannedById.get(c.categoryId) }))}
              centreLabel={`spent ${when}`}
              accessibilityLabel={`Spending ${when} by category. Largest: ${spend[0]!.name}, ${inr(spend[0]!.amount)}.`}
            />
          )}
          {spend.some((c) => {
            const planned = plannedById.get(c.categoryId);
            return planned !== undefined && Money.compare(c.amount, planned) > 0;
          }) ? (
            <Text variant="caption" color="textSecondary">
              ▲ = over its plan.
            </Text>
          ) : null}
        </Card>

        <Card style={styles.panel}>
          <SectionHead title="Monthly spend" />
          {months.length > 0 && months.some((m) => !Money.isZero(m.expenses)) ? (
            <ColumnChart
              columns={months.map((m) => ({ label: monthLabel(m.month), title: monthLabel(m.month), value: m.expenses }))}
              format={compact}
              accessibilityLabel={`Spending per month for the last ${months.length} months; ${when} ${inr(months[months.length - 1]!.expenses)}.`}
            />
          ) : (
            <Text variant="secondary" color="textSecondary" style={styles.empty}>
              Months appear here as you record spending.
            </Text>
          )}
        </Card>
      </Grid>

      <Grid columns={2}>
        <Card style={styles.list}>
          <SectionHead title={isCurrent ? 'Accounts' : 'Accounts today'} />
          {balances.isPending ? (
            <LoadingState label="Calculating balances…" />
          ) : balances.isError ? (
            <ErrorState message={balances.error.message} onRetry={() => void balances.refetch()} />
          ) : (
            <>
              {/* Accounts holding nothing are counted, not listed: a column of ₹0 says nothing. */}
              {cashAccounts
                .filter((a) => !Money.isZero(a.balance))
                .map((a, i, list) => <AccountRow key={a.id} account={a} last={i === list.length - 1} />)}
              {cashAccounts.some((a) => Money.isZero(a.balance)) ? (
                <Text variant="caption" color="textSecondary" style={styles.more}>
                  +{cashAccounts.filter((a) => Money.isZero(a.balance)).length} with no balance
                </Text>
              ) : null}
            </>
          )}
        </Card>

        <Card style={styles.list}>
          <SectionHead
            title="Recent"
            trailing={<Button label="View all →" variant="ghost" size="small" onPress={() => router.push('/transactions')} />}
          />
          {transactions.isPending ? (
            <LoadingState label="Loading transactions…" />
          ) : transactions.isError ? (
            <ErrorState message={transactions.error.message} onRetry={() => void transactions.refetch()} />
          ) : (transactions.data?.length ?? 0) === 0 ? (
            <Text variant="secondary" color="textSecondary" style={styles.empty}>
              Nothing recorded yet.
            </Text>
          ) : (
            (transactions.data ?? []).map((t, i, list) => (
              <ListRow
                key={t.id}
                onPress={() => router.push(`/transaction/${t.id}`)}
                title={transactionTitle(t)}
                meta={transactionMeta(t)}
                amount={signedAmount(t)}
                amountTone={amountTone(t)}
                last={i === list.length - 1}
              />
            ))
          )}
        </Card>
      </Grid>
    </Screen>
  );
}

/** Change in month-end net worth since last month, as a Metric delta. */
function netWorthChange(points: readonly { netWorth: Money.Paise }[], when: string) {
  if (points.length < 2) return {};
  const change = Money.subtract(points[points.length - 1]!.netWorth, points[points.length - 2]!.netWorth);
  if (Money.isZero(change)) return { delta: `no change ${when}`, deltaTone: 'flat' as const };
  const up = Money.isPositive(change);
  return {
    delta: `${up ? '▲ +' : '▼ −'}${Money.formatCompactINR(Money.abs(change))} ${when}`,
    deltaTone: up ? ('up' as const) : ('down' as const),
  };
}

function AccountRow({ account, last }: { account: AccountBalance; last: boolean }) {
  return (
    <ListRow
      title={account.name}
      meta={account.accountClass === 'LIABILITY' ? 'Owed' : undefined}
      amount={Money.formatINR(account.balance)}
      // Money owed is not a loss: the label carries the meaning, not red text.
      amountTone="textPrimary"
      last={last}
    />
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[3] },
  list: { gap: 0 },
  setup: { gap: space[3], alignItems: 'flex-start', maxWidth: 560 },
  empty: { paddingVertical: space[4] },
  more: { paddingTop: space[3] },
});
