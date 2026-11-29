import { Money } from '@life-os/finance-core';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ColumnChart } from '@/components/charts';
import { WeekStrip } from '@/components/fitness/WeekStrip';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Grid,
  HeroCard,
  ListRow,
  LoadingState,
  Metric,
  Ring,
  Screen,
  SectionHead,
  Text,
} from '@/components/ui';
import { fontFamily, space } from '@/design/tokens';
import { amountTone, signedAmount, transactionMeta, transactionTitle } from '@/lib/format';
import { useHasChartOfAccounts } from '@/lib/queries/accounts';
import { monthKey, useBudget } from '@/lib/queries/budgets';
import { localDateISO, useFitnessWeek, useTrainingPlan, WEEKDAY_NAMES } from '@/lib/queries/fitness';
import { greetingFor, useProfile } from '@/lib/queries/profile';
import { useMonthSummaries, useMonthSummary } from '@/lib/queries/summary';
import { useTransactions } from '@/lib/queries/transactions';
import { Consistency } from '@life-os/fitness-core';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const compact = (paise: number) => Money.formatCompactINR(Money.paise(Math.round(paise)));

/**
 * Home: both modules at a glance (docs/design/DIRECTION_B.md, Step 3).
 * A greeting with one sentence of real figures, four tiles, money and
 * training side by side as pictures, and the latest entries.
 */
export default function HomeScreen() {
  const router = useRouter();
  const month = monthKey();
  const today = localDateISO();
  const profile = useProfile();
  const accounts = useHasChartOfAccounts();
  const summary = useMonthSummary(month);
  const trend = useMonthSummaries(month, 6);
  const budget = useBudget(month);
  const week = useFitnessWeek(today);
  const plan = useTrainingPlan();
  const recent = useTransactions(4);

  // Never any part of the email address: a display name, or no name at all.
  const title = greetingFor(profile.data?.displayName);
  const now = new Date();
  const eyebrow = `${WEEKDAY_NAMES[(now.getDay() + 6) % 7]} ${now.getDate()} ${MONTHS[now.getMonth()]}`.toUpperCase();
  const quickAdd = <Button pill label="＋ Quick add" onPress={() => router.push('/assistant')} />;

  if (accounts.isPending || summary.isPending) {
    return (
      <Screen eyebrow={eyebrow} title={title}>
        <LoadingState label="Loading your month…" />
      </Screen>
    );
  }
  if (summary.isError) {
    return (
      <Screen eyebrow={eyebrow} title={title}>
        <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
      </Screen>
    );
  }
  if ((accounts.data?.length ?? 0) === 0) {
    return (
      <Screen eyebrow={eyebrow} title={title}>
        <EmptyState
          title="Set up your accounts to begin"
          description="One tap creates your accounts and categories. Nothing is posted; every balance starts at zero."
          actionLabel="Go to Finance"
          onAction={() => router.push('/finance')}
        />
      </Screen>
    );
  }

  const s = summary.data!;
  const b = budget.data?.summary;
  const hasBudget = (b?.allocations.length ?? 0) > 0;
  const months = trend.data ?? [];
  const w = week.data?.summary;

  // The next planned training day, rest left out.
  const nextUp = Array.from({ length: 7 }, (_, i) => Consistency.addDays(today, i + 1))
    .map((date) => ({ date, day: plan.data?.days.find((d) => d.weekday === Consistency.isoWeekdayOf(date)) }))
    .find((x) => x.day && x.day.kind !== 'recovery');

  // One sentence, only from figures that exist.
  const line = [
    hasBudget && b ? `${Money.formatINR(b.totalRemaining)} left of your ${Money.formatINR(b.totalPlanned)} plan` : null,
    w && w.planned > 0 ? (w.remaining > 0 ? `${w.remaining} session${w.remaining === 1 ? '' : 's'} to go this week` : 'every session this week done') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Screen eyebrow={eyebrow} title={title} action={quickAdd}>
      <HeroCard
        eyebrow="This month"
        title={
          s.transactionCount === 0
            ? 'A fresh start.'
            : hasBudget && b && b.totalOverspend > 0
              ? 'Over your plan this month.'
              : hasBudget && b && b.utilisation >= 0.9
                ? 'Close to your plan.'
                : 'A little progress adds up.'
        }
        body={line || undefined}
        aside={
          hasBudget && b ? (
            <View style={styles.ringWrap}>
              <Ring
                value={b.utilisation}
                size={112}
                thickness={10}
                caption={`${Math.round(b.utilisation * 100)}%`}
                accessibilityLabel={`${Math.round(b.utilisation * 100)}% of this month's budget used`}
              />
              <Text variant="caption" color="textSecondary">
                of budget used
              </Text>
            </View>
          ) : undefined
        }
      />

      <Grid columns={4}>
        <Metric label="Income" value={Money.formatINR(s.income)} trend={months.map((m) => m.income)} />
        <Metric
          label="Spent so far"
          value={Money.formatINR(s.expenses)}
          footnote={hasBudget && b ? `of ${Money.formatINR(b.totalPlanned)} planned` : undefined}
          trend={months.map((m) => m.expenses)}
        />
        <Metric
          label="Set aside"
          value={Money.formatINR(s.saved)}
          footnote={s.savingsRate === null ? 'No income yet' : `${Math.round(s.savingsRate * 100)}% of income`}
        />
        <Metric
          label="Workouts this week"
          value={w && w.planned > 0 ? `${w.done} / ${w.planned}` : '—'}
          footnote={w && w.missed > 0 ? `${w.missed} missed` : undefined}
        />
      </Grid>

      <Grid columns={2}>
        <Card style={styles.panel}>
          <SectionHead
            title="Money"
            trailing={<Button label="Open finance →" variant="ghost" size="small" onPress={() => router.push('/finance')} />}
          />
          {months.some((m) => !Money.isZero(m.expenses)) ? (
            <ColumnChart
              columns={months.map((m) => ({ label: MONTHS[Number(m.month.slice(5, 7)) - 1]!, value: m.expenses }))}
              format={compact}
              height={160}
              accessibilityLabel={`Spending per month; this month ${Money.formatINR(s.expenses)}.`}
            />
          ) : (
            <Text variant="secondary" color="textSecondary">
              Spending by month appears as you record it.
            </Text>
          )}
        </Card>

        <Card style={styles.panel}>
          <SectionHead
            title="Training"
            trailing={<Button label="Open fitness →" variant="ghost" size="small" onPress={() => router.push('/fitness')} />}
          />
          {w && w.days.some((d) => d.status !== 'unplanned') ? (
            <>
              <WeekStrip days={w.days} today={today} />
              {nextUp?.day ? (
                <View style={styles.next}>
                  <Text variant="caption" color="textSecondary" style={styles.nextLabel}>
                    NEXT UP
                  </Text>
                  <Text variant="secondary" style={styles.strong}>
                    {nextUp.day.label} · {WEEKDAY_NAMES[Consistency.isoWeekdayOf(nextUp.date) - 1]}
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.next}>
              <Text variant="secondary" color="textSecondary">
                No training plan yet.
              </Text>
              <Button label="Set up your week" size="small" onPress={() => router.push('/fitness')} style={styles.left} />
            </View>
          )}
        </Card>
      </Grid>

      <Card style={styles.list}>
        <SectionHead
          title="Recent"
          trailing={<Button label="See all →" variant="ghost" size="small" onPress={() => router.push('/transactions')} />}
        />
        {(recent.data ?? []).length === 0 ? (
          <Text variant="secondary" color="textSecondary">
            Nothing recorded yet.
          </Text>
        ) : (
          (recent.data ?? []).map((t, i, list) => (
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[3] },
  list: { gap: 0 },
  ringWrap: { alignItems: 'center', gap: space[1] },
  next: { gap: 2, paddingTop: space[2] },
  nextLabel: { fontFamily: fontFamily.semibold, letterSpacing: 0.8 },
  strong: { fontFamily: fontFamily.semibold },
  left: { alignSelf: 'flex-start', marginTop: space[2] },
});
