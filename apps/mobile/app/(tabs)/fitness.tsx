import { Consistency } from '@life-os/fitness-core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  ListRow,
  LoadingState,
  Screen,
  SectionHead,
  Select,
  Text,
} from '@/components/ui';
import { space } from '@/design/tokens';
import {
  type ConditioningActivity,
  type Intensity,
  localDateISO,
  useFitnessWeek,
  useLogConditioning,
  useRecentSessions,
  useSeedProgramme,
  useSkipDay,
  useStartSession,
  useTrainingPlan,
  useUnskipDay,
  useWorkoutTemplates,
  WEEKDAY_NAMES,
  type PlanDay,
  type WorkoutTemplate,
} from '@/lib/queries/fitness';

/**
 * Functional first version of the Fitness tab: the week as planned and as it
 * happened, today's session, and logging. Visual design follows later
 * (docs/design/DIRECTION_B.md Step 5).
 */

/** Every status as a symbol and a word, never colour alone. */
const STATUS: Record<
  Consistency.DayStatus,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'brand' }
> = {
  done: { label: '✓ Done', tone: 'success' },
  partial: { label: '◐ Partial', tone: 'warning' },
  in_progress: { label: '● In progress', tone: 'info' },
  skipped: { label: '– Skipped', tone: 'neutral' },
  missed: { label: '✕ Missed', tone: 'danger' },
  upcoming: { label: '○ Upcoming', tone: 'neutral' },
  rest: { label: 'Rest day', tone: 'neutral' },
  optional: { label: 'Optional', tone: 'neutral' },
  unplanned: { label: 'No plan', tone: 'neutral' },
};

const ACTIVITIES: { value: ConditioningActivity; label: string }[] = [
  { value: 'boxing', label: 'Boxing' },
  { value: 'muay_thai', label: 'Muay Thai' },
  { value: 'kickboxing', label: 'Kickboxing' },
  { value: 'bjj', label: 'BJJ' },
  { value: 'wrestling', label: 'Wrestling' },
  { value: 'running', label: 'Running' },
  { value: 'other', label: 'Other' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mon 30 Nov" from a YYYY-MM-DD calendar date. */
function shortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${WEEKDAY_NAMES[Consistency.isoWeekdayOf(iso) - 1]} ${d} ${MONTHS[(m ?? 1) - 1]}`;
}

function planDayDetail(day: PlanDay): string {
  switch (day.kind) {
    case 'gym':
      return day.exerciseCount !== null
        ? `${day.exerciseCount} exercises · ${day.workingSets} working sets`
        : 'Gym session';
    case 'striking':
      return 'Striking session';
    case 'optional':
      return 'Optional: train if you feel like it';
    case 'recovery':
      return 'Rest';
  }
}

const reps = (min: number, max: number) => (min === max ? `${min}` : `${min}–${max}`);

const INTENSITIES: { value: Intensity; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'hard', label: 'Hard' },
];

export default function FitnessScreen() {
  const router = useRouter();
  const today = localDateISO();
  const week = useFitnessWeek(today);
  const recent = useRecentSessions(14);
  const seed = useSeedProgramme();
  const start = useStartSession();
  const skip = useSkipDay();
  const unskip = useUnskipDay();
  const plan = useTrainingPlan();
  const templates = useWorkoutTemplates();
  const [showLog, setShowLog] = useState(false);

  if (week.isPending) {
    return (
      <Screen eyebrow="FITNESS" title="Train with intention.">
        <LoadingState label="Loading your week…" />
      </Screen>
    );
  }

  if (week.isError) {
    return (
      <Screen eyebrow="FITNESS" title="Train with intention.">
        <ErrorState message={week.error.message} onRetry={() => void week.refetch()} />
      </Screen>
    );
  }

  const { summary, labels, todaySessionId } = week.data;
  const hasPlan = summary.days.some((d) => d.status !== 'unplanned');

  if (!hasPlan) {
    return (
      <Screen eyebrow="FITNESS" title="Train with intention.">
        <EmptyState
          title="No sessions logged yet"
          description="Set up your weekly plan: four gym days, two striking days and a recovery day. Past sessions always keep what they were, even if you change the plan later."
          actionLabel={seed.isPending ? 'Setting up…' : 'Set up your week'}
          onAction={seed.isPending ? undefined : () => seed.mutate()}
        />
        {seed.isError ? (
          <Text variant="caption" color="danger">
            {seed.error.message}
          </Text>
        ) : null}
      </Screen>
    );
  }

  const todayIndex = summary.days.findIndex((d) => d.date === today);
  const todayDay = summary.days[todayIndex]!;
  const weekday = todayIndex + 1;
  const mutationError = start.error ?? skip.error ?? unskip.error;

  // The next three training days from the current plan, rest days left out.
  const upNext = Array.from({ length: 7 }, (_, i) => Consistency.addDays(today, i + 1))
    .map((date) => ({ date, day: plan.data?.days.find((d) => d.weekday === Consistency.isoWeekdayOf(date)) }))
    .filter((x): x is { date: string; day: PlanDay } => x.day !== undefined && x.day.kind !== 'recovery')
    .slice(0, 3);

  const startTemplate = (template: WorkoutTemplate) =>
    // Idempotent: today's session for this template is reopened, not duplicated.
    start.mutate(
      { templateId: template.id, date: today },
      { onSuccess: (id) => router.push(`/workout/${id}`) },
    );
  // Templates in the order the week uses them, not alphabetically.
  const firstDay = (id: string) => plan.data?.days.find((d) => d.templateId === id)?.weekday ?? 8;
  const orderedTemplates = [...(templates.data ?? [])].sort((a, b) => firstDay(a.id) - firstDay(b.id));
  const todayIsConditioning = todayDay.kind === 'striking' || todayDay.kind === 'optional';

  const openWorkout = () => {
    if (todaySessionId) {
      router.push(`/workout/${todaySessionId}`);
      return;
    }
    if (!todayDay.templateId) return;
    start.mutate(
      { templateId: todayDay.templateId, date: today },
      { onSuccess: (id) => router.push(`/workout/${id}`) },
    );
  };

  const recentLogged = (recent.data ?? []).filter((s) => s.status === 'completed' || s.status === 'in_progress');
  const tally = [
    `${summary.done} of ${summary.planned} planned sessions done`,
    summary.missed ? `${summary.missed} missed` : null,
    summary.remaining ? `${summary.remaining} to go` : null,
    summary.optionalDone ? `${summary.optionalDone} optional` : null,
  ].filter(Boolean);

  return (
    <Screen eyebrow="FITNESS" title="Train with intention." subtitle={`This week: ${tally.join(' · ')}`}>
      <Card style={styles.panel}>
        <SectionHead
          title={`Today · ${WEEKDAY_NAMES[weekday - 1]} · ${labels[weekday] ?? ''}`}
          trailing={<Badge label={STATUS[todayDay.status].label} tone={STATUS[todayDay.status].tone} />}
        />

        {todayDay.kind === 'recovery' ? (
          <Text variant="secondary" color="textSecondary">
            Rest day. Recovery is part of the plan.
          </Text>
        ) : null}

        {todayDay.kind === 'gym' ? (
          <View style={styles.actions}>
            {todayDay.status !== 'skipped' ? (
              <Button
                label={
                  todayDay.status === 'done' ? 'View workout' : todaySessionId ? 'Continue workout' : 'Start workout'
                }
                loading={start.isPending}
                onPress={openWorkout}
              />
            ) : null}
            <DaySkipButton status={todayDay.status} date={today} skip={skip} unskip={unskip} />
          </View>
        ) : null}

        {todayDay.kind === 'striking' || todayDay.kind === 'optional' ? (
          <>
            {todayDay.status === 'done' ? (
              <Text variant="secondary" color="textSecondary">
                Nice, logged.
              </Text>
            ) : todayDay.status !== 'skipped' ? (
              <ConditioningForm date={today} />
            ) : null}
            {todayDay.kind === 'striking' ? (
              <DaySkipButton status={todayDay.status} date={today} skip={skip} unskip={unskip} />
            ) : null}
          </>
        ) : null}

        {mutationError ? (
          <Text variant="caption" color="danger">
            {mutationError.message}
          </Text>
        ) : null}
      </Card>

      <Card style={styles.panel}>
        <SectionHead title="Up next" subtitle="Your next training days" />
        {upNext.length === 0 ? (
          <Text variant="caption" color="textSecondary">
            Nothing planned in the next week.
          </Text>
        ) : (
          upNext.map(({ date, day }, i) => (
            <ListRow
              key={date}
              title={`${shortDate(date)} · ${day.label}`}
              meta={planDayDetail(day)}
              last={i === upNext.length - 1}
            />
          ))
        )}
      </Card>

      <Card style={styles.panel}>
        <SectionHead
          title="Train now"
          subtitle={
            todayDay.kind === 'recovery' ? 'It is a rest day, but you can still train.' : 'Any workout, any day.'
          }
        />
        <View style={styles.actions}>
          {orderedTemplates.map((t) => (
            <Button
              key={t.id}
              label={`Start ${t.name}`}
              variant="secondary"
              size="small"
              loading={start.isPending && start.variables?.templateId === t.id}
              onPress={() => startTemplate(t)}
            />
          ))}
          {!todayIsConditioning ? (
            <Button
              label={showLog ? 'Hide' : 'Log boxing, BJJ or a run'}
              variant="ghost"
              size="small"
              onPress={() => setShowLog((v) => !v)}
            />
          ) : null}
        </View>
        {showLog && !todayIsConditioning ? <ConditioningForm date={today} /> : null}
      </Card>

      <Card style={styles.panel}>
        <SectionHead title="This week" subtitle="As planned, and as it happened" />
        {summary.days.map((day, i) => {
          const wd = i + 1;
          const isToday = day.date === today;
          return (
            <ListRow
              key={day.date}
              title={`${WEEKDAY_NAMES[wd - 1]} · ${labels[wd] ?? '—'}`}
              meta={isToday ? 'Today' : day.date}
              trailing={
                <View style={styles.rowEnd}>
                  <Badge label={STATUS[day.status].label} tone={STATUS[day.status].tone} />
                  {/* Past days can be marked skipped after the fact, and a skip undone. */}
                  {!isToday && (day.status === 'missed' || day.status === 'skipped') ? (
                    <DaySkipButton status={day.status} date={day.date} skip={skip} unskip={unskip} />
                  ) : null}
                </View>
              }
              last={i === summary.days.length - 1}
            />
          );
        })}
      </Card>

      <Card style={styles.panel}>
        <SectionHead title="Your plan" subtitle="What each workout contains" />
        {orderedTemplates.map((t) => (
          <View key={t.id} style={styles.template}>
            <Text variant="cardHeading">{t.name}</Text>
            {t.exercises.map((e) => (
              <Text key={e.name} variant="caption" color="textSecondary">
                {e.name} · {e.targetSets} × {reps(e.repMin, e.repMax)}
              </Text>
            ))}
          </View>
        ))}
        {templates.isError ? (
          <Text variant="caption" color="danger">
            {templates.error.message}
          </Text>
        ) : null}
      </Card>

      <Card style={styles.panel}>
        <SectionHead title="Recent workouts" subtitle="Last 14 days" />
        {recentLogged.length === 0 ? (
          <Text variant="caption" color="textSecondary">
            No workouts logged yet. They appear here once you start one.
          </Text>
        ) : (
          recentLogged.map((s, i) => (
            <ListRow
              key={s.id}
              title={s.name}
              meta={s.performedOn}
              trailing={
                <Badge
                  label={s.status === 'completed' ? '✓ Completed' : '● In progress'}
                  tone={s.status === 'completed' ? 'success' : 'info'}
                />
              }
              onPress={() => router.push(`/workout/${s.id}`)}
              last={i === recentLogged.length - 1}
            />
          ))
        )}
      </Card>

    </Screen>
  );
}

function DaySkipButton({
  status,
  date,
  skip,
  unskip,
}: {
  status: Consistency.DayStatus;
  date: string;
  skip: ReturnType<typeof useSkipDay>;
  unskip: ReturnType<typeof useUnskipDay>;
}) {
  if (status === 'skipped') {
    return (
      <Button
        label="Undo skip"
        variant="ghost"
        size="small"
        accessibilityLabel={`Undo skip on ${date}`}
        loading={unskip.isPending && unskip.variables === date}
        onPress={() => unskip.mutate(date)}
      />
    );
  }
  // Once sets are logged a day cannot be skipped (the database refuses it).
  if (status === 'upcoming' || status === 'missed') {
    return (
      <Button
        label={status === 'missed' ? 'Mark skipped' : 'Skip today'}
        variant="ghost"
        size="small"
        accessibilityLabel={`Skip training on ${date}`}
        loading={skip.isPending && skip.variables?.date === date}
        onPress={() => skip.mutate({ date })}
      />
    );
  }
  return null;
}

function ConditioningForm({ date }: { date: string }) {
  const log = useLogConditioning();
  const [activity, setActivity] = useState<ConditioningActivity>('boxing');
  const [minutes, setMinutes] = useState('60');
  const [intensity, setIntensity] = useState<Intensity>('moderate');
  const parsed = Number(minutes);
  const valid = Number.isInteger(parsed) && parsed > 0 && parsed <= 600;

  return (
    <View style={styles.form}>
      <Select label="Activity" value={activity} onChange={setActivity} options={ACTIVITIES} />
      <View style={styles.field}>
        <Input label="Minutes" numeric value={minutes} onChangeText={setMinutes} />
      </View>
      <Select label="Intensity" value={intensity} onChange={setIntensity} options={INTENSITIES} />
      <Button
        label="Log session"
        disabled={!valid}
        loading={log.isPending}
        onPress={() => log.mutate({ date, activity, minutes: parsed, intensity })}
        style={styles.start}
      />
      {!valid && minutes !== '' ? (
        <Text variant="caption" color="danger">
          Minutes must be a whole number from 1 to 600.
        </Text>
      ) : null}
      {log.isError ? (
        <Text variant="caption" color="danger">
          {log.error.message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[2] },
  actions: { flexDirection: 'row', gap: space[2], alignItems: 'center', flexWrap: 'wrap' },
  rowEnd: { flexDirection: 'row', gap: space[2], alignItems: 'center' },
  form: { gap: space[2] },
  field: { width: 140 },
  start: { alignSelf: 'flex-start' },
  template: { gap: 2, paddingVertical: space[2] },
});
