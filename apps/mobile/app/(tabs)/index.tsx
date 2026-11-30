import { Budgets, Goals, Money } from '@life-os/finance-core';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ColumnChart, DonutChart, RankedBars, Sparkline } from '@/components/charts';
import { WeekStrip } from '@/components/fitness/WeekStrip';
import { WeekRecap } from '@/components/home/WeekRecap';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Grid,
  HeroCard,
  ListRow,
  LoadingState,
  ProgressBar,
  Metric,
  Ring,
  Screen,
  SectionHead,
  Text,
} from '@/components/ui';
import { useColors, useLayout } from '@/design/theme';
import { fontFamily, space } from '@/design/tokens';
import { amountTone, signedAmount, transactionMeta, transactionTitle } from '@/lib/format';
import { cardsToPay, useAccountBalances, useEmergencyFund, useHasChartOfAccounts } from '@/lib/queries/accounts';
import { monthKey, useBudget } from '@/lib/queries/budgets';
import { ACTIVITY_LABELS, dayLabel, recordText } from '@/lib/fitness-format';
import {
  localDateISO,
  useFitnessWeek,
  useRecordsThisMonth,
  useTrainingStreak,
  useStartSession,
  useTrainingPlan,
  useWorkoutDiary,
  WEEKDAY_NAMES,
} from '@/lib/queries/fitness';
import { greetingFor, useProfile } from '@/lib/queries/profile';
import { shiftMonth, useCategorySpend, useMonthSummaries, useMonthSummary, useNetWorthTrend } from '@/lib/queries/summary';
import { useTransactions } from '@/lib/queries/transactions';
import { Consistency, Records } from '@life-os/fitness-core';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const compact = (paise: number) => Money.formatCompactINR(Money.paise(Math.round(paise)));

/**
 * Home: both modules at a glance (docs/design/DIRECTION_B.md, Step 3).
 * A greeting and today's one thing to do, four tiles, where the money went
 * and how the week is going as pictures, then the latest entries.
 */
export default function HomeScreen() {
  const router = useRouter();
  const colors = useColors();
  const { isMobile } = useLayout();
  const month = monthKey();
  const today = localDateISO();
  const profile = useProfile();
  const accounts = useHasChartOfAccounts();
  const summary = useMonthSummary(month);
  const trend = useMonthSummaries(month, 6);
  // F-39: months covered averages the last 6 completed months, never this one.
  const completed = useMonthSummaries(shiftMonth(month, -1), 6);
  const worthTrend = useNetWorthTrend(month, 6);
  const budget = useBudget(month);
  const week = useFitnessWeek(today);
  const plan = useTrainingPlan();
  const recent = useTransactions(5);
  const categories = useCategorySpend(month);
  const diary = useWorkoutDiary(6);
  const records = useRecordsThisMonth();
  const streak = useTrainingStreak(12);
  const start = useStartSession();
  const fund = useEmergencyFund();
  const balances = useAccountBalances();
  const owed = balances.data ? cardsToPay(balances.data) : null;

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

  const labels = week.data?.labels ?? {};
  const todayIndex = w?.days.findIndex((d) => d.date === today) ?? -1;
  const todayDay = todayIndex >= 0 ? w!.days[todayIndex] : undefined;
  const todayLabel = labels[todayIndex + 1];
  const todaySessionId = week.data?.todaySessionId ?? null;
  const spend = categories.data ?? [];

  // Goals: the user's own targets against what the ledger says.
  const savingsTarget = budget.data?.savingsTarget ?? null;
  const savings = savingsTarget === null ? null : Goals.progress(s.saved, savingsTarget);
  // Month-end net worth, and its change since last month (finance-core maths).
  const worthPoints = worthTrend.data ?? [];
  const worthDelta =
    worthPoints.length >= 2
      ? Money.subtract(worthPoints[worthPoints.length - 1]!.netWorth, worthPoints[worthPoints.length - 2]!.netWorth)
      : null;
  const worthChange =
    worthDelta === null
      ? null
      : Money.isZero(worthDelta)
        ? 'No change since last month'
        : `${Money.isPositive(worthDelta) ? '▲ +' : '▼ −'}${Money.formatINR(Money.abs(worthDelta))} since last month`;
  const hasSavingsAccount = (accounts.data ?? []).some((a) => a.countsAsSavings);
  const ef = fund.data ?? null;
  const efGoal = ef?.target != null ? Goals.progress(ef.balance, ef.target) : null;
  const covered = ef
    ? Goals.monthsCovered(
        ef.balance,
        (completed.data ?? []).map((m) => m.expenses),
      )
    : null;

  // The next planned training day, rest left out.
  const nextUp = Array.from({ length: 7 }, (_, i) => Consistency.addDays(today, i + 1))
    .map((date) => ({
      date,
      day: plan.data?.days.find((d) => d.weekday === Consistency.isoWeekdayOf(date)),
    }))
    .find((x) => x.day && x.day.kind !== 'recovery');

  // The most recent finished session of either kind.
  const last = (diary.data ?? []).find((e) => e.kind === 'conditioning' || e.status === 'completed');
  const lastLine = !last
    ? null
    : last.kind === 'workout'
      ? `${last.name} · ${dayLabel(last.date)} · ${last.exercises.flatMap((e) => e.sets).filter(Records.isWorkingSet).length} sets`
      : `${ACTIVITY_LABELS[last.activity] ?? 'Session'} · ${dayLabel(last.date)} · ${Math.round(last.durationSeconds / 60)} min`;

  // Today, in a few warm words: what the plan says and how it went.
  const heroTitle = (() => {
    switch (todayDay?.status) {
      case 'done':
        return 'Done for today. Nice work.';
      case 'in_progress':
        return `${todayLabel ?? 'Workout'} in progress.`;
      case 'skipped':
        return 'Taking today off. Back at it tomorrow.';
      case 'rest':
        return 'Rest day. Recover well.';
      case 'upcoming':
      case 'partial':
      case 'optional':
        return todayLabel ? `${todayLabel} day today.` : 'Training today.';
      default:
        return s.transactionCount === 0 ? 'Welcome. A fresh start.' : 'Good to see you.';
    }
  })();

  // One line, only from figures that exist.
  const line = [
    // The overall total, the same figure the ring shows: one category over and
    // others under is not "over the plan".
    hasBudget && b
      ? Money.compare(b.totalActual, b.totalPlanned) > 0
        ? `${Money.formatINR(Money.subtract(b.totalActual, b.totalPlanned))} over this month's plan`
        : `${Money.formatINR(Money.subtract(b.totalPlanned, b.totalActual))} left of your ${Money.formatCompactINR(b.totalPlanned)} plan`
      : null,
    // F-32: spending the plan doesn't cover, so the line never flatters.
    hasBudget && b && Money.isPositive(Budgets.outsidePlan(s.expenses, b))
      ? `+ ${Money.formatINR(Budgets.outsidePlan(s.expenses, b))} outside it`
      : null,
    w && w.planned > 0
      ? w.remaining > 0
        ? `${w.remaining} session${w.remaining === 1 ? '' : 's'} to go this week`
        : 'every session this week done'
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Today's one training action, then the money one.
  const todayAction = (() => {
    if (!todayDay || todayDay.status === 'skipped') return null;
    if (todayDay.kind === 'gym' && todayDay.templateId) {
      if (todayDay.status === 'done') return null;
      const label = todaySessionId ? 'Continue workout →' : `Start ${todayLabel ?? 'workout'} →`;
      return (
        <Button
          pill
          variant="hero"
          label={label}
          loading={start.isPending}
          onPress={() =>
            todaySessionId
              ? router.push(`/workout/${todaySessionId}`)
              : start.mutate(
                  { templateId: todayDay.templateId!, date: today },
                  { onSuccess: (id) => router.push(`/workout/${id}`) },
                )
          }
        />
      );
    }
    if ((todayDay.kind === 'striking' || todayDay.kind === 'optional') && todayDay.status !== 'done') {
      return <Button pill variant="hero" label="Log today's session →" onPress={() => router.push('/fitness')} />;
    }
    return null;
  })();

  return (
    <Screen eyebrow={eyebrow} title={title} action={quickAdd}>
      <HeroCard
        eyebrow="Today"
        title={heroTitle}
        body={line || undefined}
        aside={
          hasBudget && b ? (
            <View style={styles.ringWrap}>
              <Ring
                value={b.utilisation}
                size={isMobile ? 84 : 112}
                thickness={isMobile ? 8 : 10}
                caption={`${Math.round(b.utilisation * 100)}%`}
                accessibilityLabel={`${Math.round(b.utilisation * 100)}% of this month's budget used`}
                tone="hero"
              />
              <Text variant="caption" color="onHeroSecondary">
                of budget used
              </Text>
            </View>
          ) : undefined
        }>
        {todayAction}
        <Button
          pill
          variant="secondary"
          label="Add expense"
          onPress={() => router.push('/transaction/new')}
          // On the tinted hero a transparent outline vanishes in dark mode.
          style={{ backgroundColor: colors.surfacePrimary }}
        />
      </HeroCard>

      <WeekRecap />

      <Grid columns={5}>
        <Metric label="Income" value={Money.formatINR(s.income)} trend={months.map((m) => m.income)} />
        <Metric
          label="Spent so far"
          value={Money.formatINR(s.expenses)}
          footnote={hasBudget && b ? `of ${Money.formatINR(b.totalPlanned)} planned` : undefined}
          trend={months.map((m) => m.expenses)}
        />
        <Metric
          label="Saved"
          value={Money.formatINR(s.saved)}
          // Saved = moved into the accounts marked ✓ Savings.
          footnote={s.savingsRate === null ? undefined : `${Math.round(s.savingsRate * 100)}% of income`}
        />
        <Metric label="Left" value={Money.formatINR(s.leftOver)} footnote="Income − spent − saved" />
        <Metric
          label="Workouts this week"
          value={w && w.planned > 0 ? `${w.done} / ${w.planned}` : '—'}
          footnote={[
            w && w.missed > 0 ? `${w.missed} missed` : null,
            streak.data && streak.data > 0
              ? `🔥 ${streak.data}-week streak`
              : w && w.planned > 0
                ? 'Finish the week to start a streak'
                : null,
          ]
            .filter(Boolean)
            .join(' · ') || undefined}
        />
      </Grid>

      <Grid columns={2}>
        <Card style={styles.panel}>
          <SectionHead
            title="Where it went"
            trailing={
              <Button label="Open finance →" variant="ghost" size="small" onPress={() => router.push('/finance')} />
            }
          />
          {spend.length > 0 ? (
            <DonutChart
              slices={spend.map((c) => ({ label: c.name, value: c.amount }))}
              max={5}
              size={148}
              centreLabel="this month"
              accessibilityLabel={`Spending this month by category. Largest: ${spend[0]!.name}, ${Money.formatINR(spend[0]!.amount)}.`}
            />
          ) : (
            <Text variant="secondary" color="textSecondary">
              Record a purchase and you will see where your money goes.
            </Text>
          )}
        </Card>

        <Card style={styles.panel}>
          <SectionHead
            title="Training"
            trailing={
              <Button label="Open fitness →" variant="ghost" size="small" onPress={() => router.push('/fitness')} />
            }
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
              {lastLine ? (
                <View style={styles.next}>
                  <Text variant="caption" color="textSecondary" style={styles.nextLabel}>
                    LAST SESSION
                  </Text>
                  <Text variant="secondary" style={styles.strong}>
                    {lastLine}
                  </Text>
                </View>
              ) : null}
              {(records.data?.length ?? 0) > 0 ? (
                <View style={styles.next} accessible accessibilityLabel={`${records.data!.length} personal records this month`}>
                  <Text variant="caption" color="textSecondary" style={styles.nextLabel}>
                    ★ PRS THIS MONTH
                  </Text>
                  {records.data!.slice(0, 3).map((r) => (
                    <Text
                      key={`${r.exerciseId}-${r.performedOn}`}
                      variant="secondary"
                      onPress={() => router.push(`/exercise/${r.exerciseId}`)}>
                      <Text variant="secondary" style={styles.strong}>
                        {r.name}
                      </Text>
                      {` · ${recordText(r.record)} · ${dayLabel(r.performedOn)}`}
                    </Text>
                  ))}
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.next}>
              <Text variant="secondary" color="textSecondary">
                No training plan yet.
              </Text>
              <Button
                label="Set up your week"
                size="small"
                onPress={() => router.push('/fitness')}
                style={styles.left}
              />
            </View>
          )}
        </Card>
      </Grid>

      <Grid columns={2}>
        <Card style={styles.panel}>
          <SectionHead
            title="Budget vs spent"
            trailing={
              <Button
                label={hasBudget ? 'Budget →' : 'Set a budget →'}
                variant="ghost"
                size="small"
                onPress={() => router.push('/budget')}
              />
            }
          />
          {(hasBudget && b) || savingsTarget !== null ? (
            <>
              <RankedBars
                rows={[
                  ...(savingsTarget !== null
                    ? [{ label: 'Savings', value: s.saved, display: `${compact(s.saved)} / ${compact(savingsTarget)}`, target: savingsTarget, goal: true }]
                    : []),
                  ...(b?.allocations ?? []).map((a) => ({
                    label: a.categoryName,
                    value: a.actual,
                    display: `${compact(a.actual)} / ${compact(a.planned)}`,
                    target: a.planned,
                  })),
                ]}
                max={7}
                accessibilityLabel={`Budget against spending by category${b ? `: ${Money.formatINR(b.totalActual)} spent of ${Money.formatINR(b.totalPlanned)} planned` : ''}.`}
              />
              <Text variant="caption" color="textSecondary">
                Bar = so far · tick = plan · ▲ = over · ✓ = goal met
              </Text>
            </>
          ) : (
            <Text variant="secondary" color="textSecondary">
              Give each category a monthly limit and see spending against it here.
            </Text>
          )}
        </Card>

        <Card style={styles.panel}>
          <SectionHead title="Goals" />
          {(worthTrend.data?.length ?? 0) > 0 ? (
            <View style={styles.worthRow} accessible accessibilityLabel={`Net worth ${Money.formatINR(worthTrend.data![worthTrend.data!.length - 1]!.netWorth)}`}>
              <View style={styles.goal}>
                <Text variant="secondary" style={styles.strong}>
                  Net worth
                </Text>
                <Text variant="sectionHeading" tabular>
                  {Money.formatINR(worthTrend.data![worthTrend.data!.length - 1]!.netWorth)}
                </Text>
                {worthChange ? (
                  <Text variant="caption" color="textSecondary">
                    {worthChange}
                  </Text>
                ) : null}
                <Text variant="caption" color="textSecondary">
                  Savings accounts only
                  {owed !== null && Money.isPositive(owed) ? ` · Cards to pay: ${Money.formatINR(owed)}` : ''}
                </Text>
              </View>
              {worthTrend.data!.length >= 2 ? <Sparkline values={worthTrend.data!.map((p) => p.netWorth)} /> : null}
            </View>
          ) : null}
          <View style={styles.goal}>
            <View style={styles.goalHead}>
              <Text variant="secondary" style={styles.strong}>
                Savings this month
              </Text>
              {savingsTarget === null ? (
                <Button label="Set a goal →" variant="ghost" size="small" onPress={() => router.push('/budget')} />
              ) : null}
            </View>
            {savings && savingsTarget !== null ? (
              <>
                <ProgressBar
                  value={savings.ratio}
                  label={`${Money.formatINR(s.saved)} of ${Money.formatINR(savingsTarget)}`}
                  detail={`${Math.round(savings.ratio * 100)}%`}
                />
                <Text variant="caption" color="textSecondary">
                  {!hasSavingsAccount
                    ? 'Mark your savings accounts in Settings → Accounts to count what you move there.'
                    : savings.reached
                      ? '✓ Goal reached'
                      : `${Money.formatINR(savings.remaining)} to go`}
                </Text>
              </>
            ) : (
              <Text variant="caption" color="textSecondary">
                How much do you want to save this month?
              </Text>
            )}
          </View>

          <View style={styles.goal}>
            <View style={styles.goalHead}>
              <Text variant="secondary" style={styles.strong}>
                Emergency fund
              </Text>
              {!ef || ef.target === null ? (
                <Button label="Set up →" variant="ghost" size="small" onPress={() => router.push('/accounts')} />
              ) : null}
            </View>
            {ef && efGoal && ef.target !== null ? (
              <>
                <ProgressBar
                  value={efGoal.ratio}
                  label={`${Money.formatINR(ef.balance)} of ${Money.formatINR(ef.target)}`}
                  detail={`${Math.round(efGoal.ratio * 100)}%`}
                />
                <Text variant="caption" color="textSecondary">
                  {[
                    covered !== null ? `Covers ${covered} months of spending` : null,
                    efGoal.reached ? '✓ Target reached' : `${Money.formatINR(efGoal.remaining)} to go`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </>
            ) : (
              <Text variant="caption" color="textSecondary">
                {ef
                  ? `${Money.formatINR(ef.balance)} in ${ef.name}. Set a target to track it.`
                  : 'Pick the account that holds it and a target.'}
              </Text>
            )}
          </View>
        </Card>
      </Grid>

      <Grid columns={2}>
        <Card style={styles.panel}>
          <SectionHead title="Monthly spend" />
          {months.some((m) => !Money.isZero(m.expenses)) ? (
            <ColumnChart
              columns={months.map((m) => ({
                label: MONTHS[Number(m.month.slice(5, 7)) - 1]!,
                value: m.expenses,
              }))}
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

        <Card style={styles.list}>
          <SectionHead
            title="Recent"
            trailing={
              <Button label="See all →" variant="ghost" size="small" onPress={() => router.push('/transactions')} />
            }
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
      </Grid>
    </Screen>
  );
}

const styles = StyleSheet.create({
  worthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3], flexWrap: 'wrap' },
  panel: { gap: space[3] },
  list: { gap: 0 },
  ringWrap: { alignItems: 'center', gap: space[1] },
  next: { gap: 2, paddingTop: space[2] },
  nextLabel: { fontFamily: fontFamily.semibold, letterSpacing: 0.8 },
  strong: { fontFamily: fontFamily.semibold },
  left: { alignSelf: 'flex-start', marginTop: space[2] },
  goal: { gap: space[2] },
  goalHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 32,
  },
});
