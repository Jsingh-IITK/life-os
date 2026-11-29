import { BodyweightCard } from "@/components/fitness/BodyweightCard";
import { Consistency, Measures, Records } from "@life-os/fitness-core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { ColumnChart, Sparkline } from "@/components/charts";
import { ScheduleRow } from "@/components/fitness/ScheduleRow";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Grid,
  HeroCard,
  Input,
  LoadingState,
  Metric,
  Ring,
  Screen,
  SectionHead,
  Select,
  Text,
  DateField,
  isValidDate,
} from "@/components/ui";
import { useColors } from "@/design/theme";
import { fontFamily, radius, space } from "@/design/tokens";
import {
  ACTIVITY_LABELS,
  dayLabel,
  kg,
  setsLine,
  shortDay,
  volumeLabel,
} from "@/lib/fitness-format";
import {
  type ConditioningActivity,
  type DiaryEntry,
  type Intensity,
  localDateISO,
  type PlanDay,
  useFitnessWeek,
  useLogConditioning,
  useSeedProgramme,
  useSkipDay,
  useStartSession,
  useTrainingOverview,
  useTrainingPlan,
  useUnskipDay,
  useWorkoutDiary,
  useWorkoutTemplates,
  WEEKDAY_NAMES,
  type WorkoutTemplate,
} from "@/lib/queries/fitness";

/**
 * Fitness, Direction B "Warm Cards" (docs/design/DIRECTION_B.md, Step 5):
 * one hero for today, the week at a glance, what's next, and a diary.
 * Every number is from the database through fitness-core; nothing is
 * estimated for show.
 */

const ACTIVITIES: { value: ConditioningActivity; label: string }[] = [
  { value: "boxing", label: "Boxing" },
  { value: "muay_thai", label: "Muay Thai" },
  { value: "kickboxing", label: "Kickboxing" },
  { value: "bjj", label: "BJJ" },
  { value: "wrestling", label: "Wrestling" },
  { value: "running", label: "Running" },
  { value: "other", label: "Other" },
];

const INTENSITIES: { value: Intensity; label: string }[] = [
  { value: "easy", label: "Easy" },
  { value: "moderate", label: "Moderate" },
  { value: "hard", label: "Hard" },
];

function planDayDetail(day: PlanDay | undefined): string | undefined {
  if (!day) return undefined;
  switch (day.kind) {
    case "gym":
      return day.workingSets !== null ? `${day.workingSets} sets` : "Gym";
    case "striking":
      return "Striking";
    case "optional":
      return "Optional";
    case "recovery":
      return "Recovery";
  }
}

const repRange = (min: number, max: number) =>
  min === max ? `${min}` : `${min}–${max}`;

export default function FitnessScreen() {
  const router = useRouter();
  const today = localDateISO();
  const week = useFitnessWeek(today);
  const plan = useTrainingPlan();
  const templates = useWorkoutTemplates();
  const diary = useWorkoutDiary(60);
  const overview = useTrainingOverview(8);
  const seed = useSeedProgramme();
  const start = useStartSession();
  const skip = useSkipDay();
  const unskip = useUnskipDay();
  const [chooser, setChooser] = useState<"closed" | "open" | "conditioning">(
    "closed",
  );
  const [logDate, setLogDate] = useState(today);
  const colors = useColors();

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
        <ErrorState
          message={week.error.message}
          onRetry={() => void week.refetch()}
        />
      </Screen>
    );
  }

  const { summary, labels, todaySessionId } = week.data;
  if (!summary.days.some((d) => d.status !== "unplanned")) {
    return (
      <Screen eyebrow="FITNESS" title="Train with intention.">
        <EmptyState
          title="No sessions logged yet"
          description="Set up your weekly plan: four gym days, two striking days and a recovery day. Past sessions always keep what they were, even if you change the plan later."
          actionLabel={seed.isPending ? "Setting up…" : "Set up your week"}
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
  const planDays = plan.data?.days ?? [];
  const todayPlan = planDays.find((d) => d.weekday === weekday);

  // Templates in the order the week uses them.
  const firstDay = (id: string) =>
    planDays.find((d) => d.templateId === id)?.weekday ?? 8;
  const orderedTemplates = [...(templates.data ?? [])].sort(
    (a, b) => firstDay(a.id) - firstDay(b.id),
  );

  const startTemplate = (templateId: string, date: string = today) =>
    // Idempotent: that day's session for this template reopens rather than duplicates.
    start.mutate(
      { templateId, date },
      { onSuccess: (id) => router.push(`/workout/${id}`) },
    );

  // Figures from the diary, all from logged sets.
  const entries = diary.data ?? [];
  const workouts = entries.filter(
    (e): e is Extract<DiaryEntry, { kind: "workout" }> => e.kind === "workout",
  );
  const fourWeeksAgo = Consistency.addDays(today, -27);
  const recentCount = entries.filter(
    (e) =>
      e.date >= fourWeeksAgo &&
      (e.kind === "conditioning" || e.status === "completed"),
  ).length;
  const weekSets = workouts
    .filter((w) => w.date >= summary.weekStart && w.status === "completed")
    .flatMap((w) => w.exercises.flatMap((e) => e.sets))
    .filter(Records.isWorkingSet);
  const weekVolume = Measures.totalVolume(
    weekSets.map((s) => ({ weight: Records.effectiveLoad(s), reps: s.reps })),
  );

  const upNext = Array.from({ length: 7 }, (_, i) =>
    Consistency.addDays(today, i + 1),
  )
    .map((date) => ({
      date,
      day: planDays.find((d) => d.weekday === Consistency.isoWeekdayOf(date)),
    }))
    .filter(
      (x): x is { date: string; day: PlanDay } =>
        x.day !== undefined && x.day.kind !== "recovery",
    )
    .slice(0, 3);

  // Hero: today's plan, its state, and the one thing to do now.
  const heroBody = (() => {
    switch (todayDay.status) {
      case "done":
        return "Done for today. A little progress adds up.";
      case "skipped":
        return "Skipped today. The plan picks up tomorrow.";
      case "in_progress":
        return "Workout in progress. Pick up where you left off.";
      case "rest":
        return upNext[0]
          ? `Rest day. Recovery is part of the plan. Next: ${upNext[0].day.label}, ${dayLabel(upNext[0].date)}.`
          : "Rest day. Recovery is part of the plan.";
      default:
        return planDayDetail(todayPlan) ?? "";
    }
  })();

  const heroAction = (() => {
    if (
      todayDay.kind === "gym" &&
      todayDay.status !== "skipped" &&
      todayDay.templateId
    ) {
      const label =
        todayDay.status === "done"
          ? "View workout"
          : todaySessionId
            ? "Continue workout →"
            : `Start ${labels[weekday] ?? "workout"} →`;
      return (
        <Button
          pill
          label={label}
          loading={start.isPending}
          onPress={() =>
            todaySessionId
              ? router.push(`/workout/${todaySessionId}`)
              : startTemplate(todayDay.templateId!)
          }
        />
      );
    }
    if (
      (todayDay.kind === "striking" || todayDay.kind === "optional") &&
      todayDay.status !== "done" &&
      todayDay.status !== "skipped"
    ) {
      return (
        <Button
          pill
          label="Log today's session →"
          onPress={() => setChooser("conditioning")}
        />
      );
    }
    return null;
  })();

  const canSkipToday =
    (todayDay.kind === "gym" || todayDay.kind === "striking") &&
    (todayDay.status === "upcoming" || todayDay.status === "skipped");
  const mutationError = start.error ?? skip.error ?? unskip.error;

  return (
    <Screen
      eyebrow="FITNESS"
      title="Train with intention."
      action={
        <Button
          pill
          label="＋ Log workout"
          onPress={() => setChooser(chooser === "closed" ? "open" : "closed")}
        />
      }
    >
      {chooser !== "closed" ? (
        <LogChooser
          mode={chooser}
          todayTemplateId={
            todayDay.kind === "gym" && logDate === today
              ? todayDay.templateId
              : null
          }
          templates={orderedTemplates}
          starting={
            start.isPending ? (start.variables?.templateId ?? null) : null
          }
          onStart={(id) => startTemplate(id, logDate)}
          onConditioning={() => setChooser("conditioning")}
          onClose={() => {
            setChooser("closed");
            setLogDate(today);
          }}
          date={logDate}
          today={today}
          onDate={setLogDate}
        />
      ) : null}

      <HeroCard
        eyebrow={`Today · ${WEEKDAY_NAMES[weekday - 1]}`}
        title={labels[weekday] ?? "Today"}
        body={heroBody}
        aside={
          summary.planned > 0 ? (
            <View style={styles.ringWrap}>
              <Ring
                value={summary.done / summary.planned}
                size={112}
                thickness={10}
                caption={`${summary.done}/${summary.planned}`}
                accessibilityLabel={`${summary.done} of ${summary.planned} planned sessions done this week`}
              />
              <Text variant="caption" color="textSecondary">
                sessions this week
              </Text>
            </View>
          ) : (
            <View
              style={[styles.focus, { backgroundColor: colors.surfacePrimary }]}
            >
              <Text variant="caption" color="textSecondary">
                Your plan
              </Text>
              <Text variant="cardHeading">Starts counting tomorrow</Text>
            </View>
          )
        }
      >
        {heroAction}
        {canSkipToday ? (
          <Button
            label={todayDay.status === "skipped" ? "Undo skip" : "Skip today"}
            variant="ghost"
            loading={skip.isPending || unskip.isPending}
            onPress={() =>
              todayDay.status === "skipped"
                ? unskip.mutate(today)
                : skip.mutate({ date: today })
            }
          />
        ) : null}
      </HeroCard>

      {mutationError ? (
        <Text variant="caption" color="danger">
          {mutationError.message}
        </Text>
      ) : null}

      <Grid columns={3}>
        <Metric
          label="Sessions this week"
          value={
            summary.planned > 0 ? `${summary.done} / ${summary.planned}` : "—"
          }
          footnote={
            summary.missed
              ? `${summary.missed} missed`
              : summary.remaining
                ? `${summary.remaining} to go`
                : undefined
          }
          trend={overview.data?.weeklySessions.map((w) => w.count)}
        />
        <Metric
          label="Volume this week"
          value={weekSets.length > 0 ? Measures.formatVolume(weekVolume) : "—"}
          footnote={
            weekSets.length > 0 ? `${weekSets.length} working sets` : undefined
          }
          trend={overview.data?.weeklyVolume.map((w) => w.volume)}
        />
        <Metric
          label="Last 4 weeks"
          value={diary.isSuccess ? String(recentCount) : "—"}
          footnote="sessions"
        />
      </Grid>

      <Grid columns={2}>
        {overview.data &&
        overview.data.weeklyVolume.some((w) => w.volume > 0) ? (
          <Card style={styles.panel}>
            <SectionHead title="Weekly volume" />
            <ColumnChart
              columns={overview.data.weeklyVolume.map((w) => ({
                label: shortDay(w.weekStart),
                title: `Week of ${shortDay(w.weekStart)}`,
                value: w.volume,
              }))}
              format={volumeLabel}
              height={170}
              accessibilityLabel={`Training volume per week for the last ${overview.data.weeklyVolume.length} weeks; this week ${volumeLabel(overview.data.weeklyVolume[overview.data.weeklyVolume.length - 1]!.volume)}.`}
            />
          </Card>
        ) : null}
        <BodyweightCard />
      </Grid>

      {overview.data && overview.data.highlights.length > 0 ? (
        <Card style={styles.panel}>
          <SectionHead title="Strength" />
          <Grid columns={3}>
            {overview.data.highlights.slice(0, 3).map((h) => {
              const last = h.series[h.series.length - 1]!;
              const first = h.series[0]!;
              const gained = last.topLoad - first.topLoad;
              return (
                <Pressable
                  key={h.exerciseId}
                  accessibilityRole="link"
                  accessibilityLabel={`${h.name}: top set ${kg(last.topLoad)} by ${last.bestRepsAtTop}. Open progress.`}
                  onPress={() => router.push(`/exercise/${h.exerciseId}`)}
                  style={({ pressed }) => [
                    styles.lift,
                    {
                      borderColor: colors.borderPrimary,
                      backgroundColor: pressed
                        ? colors.surfaceSecondary
                        : colors.surfacePrimary,
                    },
                  ]}
                >
                  <Text
                    variant="caption"
                    color="textSecondary"
                    numberOfLines={1}
                  >
                    {h.name}
                  </Text>
                  <View style={styles.liftRow}>
                    <Text variant="sectionHeading" tabular>
                      {kg(last.topLoad)} × {last.bestRepsAtTop}
                    </Text>
                    <Sparkline
                      values={h.series.map((p) => p.topLoad)}
                      width={72}
                      height={28}
                    />
                  </View>
                  <Text
                    variant="caption"
                    color={gained > 0 ? "textPrimary" : "textSecondary"}
                  >
                    {gained > 0
                      ? `▲ +${kg(gained)}`
                      : gained < 0
                        ? `▼ −${kg(-gained)}`
                        : "= same weight"}{" "}
                    · {h.series.length} sessions
                  </Text>
                </Pressable>
              );
            })}
            {Array.from(
              { length: Math.max(0, 3 - overview.data.highlights.length) },
              (_, i) => (
                <View
                  key={`empty${i}`}
                  style={[
                    styles.lift,
                    styles.liftEmpty,
                    { borderColor: colors.borderPrimary },
                  ]}
                >
                  <Text variant="caption" color="textSecondary">
                    Not logged
                  </Text>
                </View>
              ),
            )}
          </Grid>
        </Card>
      ) : null}

      <Grid columns={2}>
        <Card style={styles.panel}>
          <SectionHead
            title="Your week"
            trailing={
              <Button
                label="Edit week →"
                variant="ghost"
                size="small"
                onPress={() => router.push("/plan")}
              />
            }
          />
          {summary.days.map((day, i) => {
            const wd = i + 1;
            const isToday = day.date === today;
            const canMark =
              !isToday && (day.status === "missed" || day.status === "skipped");
            return (
              <ScheduleRow
                key={day.date}
                day={WEEKDAY_NAMES[wd - 1]!}
                title={labels[wd] ?? "—"}
                detail={planDayDetail(planDays.find((p) => p.weekday === wd))}
                status={day.status}
                isToday={isToday}
                trailing={
                  canMark ? (
                    <Button
                      label={
                        day.status === "skipped" ? "Undo skip" : "Mark skipped"
                      }
                      variant="ghost"
                      size="small"
                      accessibilityLabel={
                        day.status === "skipped"
                          ? `Undo skip on ${day.date}`
                          : `Skip training on ${day.date}`
                      }
                      loading={
                        (skip.isPending && skip.variables?.date === day.date) ||
                        (unskip.isPending && unskip.variables === day.date)
                      }
                      onPress={() =>
                        day.status === "skipped"
                          ? unskip.mutate(day.date)
                          : skip.mutate({ date: day.date })
                      }
                    />
                  ) : undefined
                }
              />
            );
          })}
        </Card>

        <View style={styles.column}>
          <Card style={styles.panel}>
            <SectionHead title="Up next" />
            {upNext.length === 0 ? (
              <Text variant="caption" color="textSecondary">
                Nothing planned in the next week.
              </Text>
            ) : (
              upNext.map(({ date, day }) => (
                <View key={date} style={styles.nextRow}>
                  <Text
                    variant="caption"
                    color="textSecondary"
                    style={styles.nextDate}
                  >
                    {dayLabel(date)}
                  </Text>
                  <Text variant="secondary" style={styles.strong}>
                    {day.label}
                  </Text>
                  <Text variant="caption" color="textSecondary">
                    {planDayDetail(day)}
                  </Text>
                </View>
              ))
            )}
          </Card>

          <Card style={styles.panel}>
            <SectionHead
              title="Workout diary"
              trailing={
                <Button
                  label="Open diary →"
                  variant="ghost"
                  size="small"
                  onPress={() => router.push("/workouts")}
                />
              }
            />
            {entries.length === 0 ? (
              <Text variant="caption" color="textSecondary">
                Nothing logged yet. Tap Log workout to start your first one.
              </Text>
            ) : (
              entries
                .slice(0, 3)
                .map((e) => <DiaryLine key={`${e.kind}-${e.id}`} entry={e} />)
            )}
          </Card>
        </View>
      </Grid>

      <Card style={styles.panel}>
        <SectionHead
          title="Your plan"
          trailing={
            <Button
              label="Edit plan →"
              variant="ghost"
              size="small"
              onPress={() => router.push("/plan")}
            />
          }
        />
        <Grid columns={3}>
          {orderedTemplates.map((t) => (
            <View key={t.id} style={styles.template}>
              <Text variant="cardHeading">{t.name}</Text>
              {t.exercises.map((e) => (
                <Pressable
                  key={e.exerciseId}
                  accessibilityRole="link"
                  accessibilityLabel={`${e.name} progress`}
                  onPress={() => router.push(`/exercise/${e.exerciseId}`)}
                  style={styles.planExercise}
                >
                  <Text variant="caption" color="textSecondary">
                    {e.name} · {e.targetSets} × {repRange(e.repMin, e.repMax)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </Grid>
      </Card>
    </Screen>
  );
}

function DiaryLine({ entry }: { entry: DiaryEntry }) {
  const router = useRouter();
  if (entry.kind === "conditioning") {
    return (
      <View style={styles.diaryLine}>
        <Text variant="secondary" style={styles.strong}>
          {ACTIVITY_LABELS[entry.activity] ?? "Conditioning"}
        </Text>
        <Text variant="caption" color="textSecondary">
          {dayLabel(entry.date)} ·{" "}
          {Measures.formatDuration(Measures.seconds(entry.durationSeconds))} ·{" "}
          {entry.intensity}
        </Text>
      </View>
    );
  }
  const top = entry.exercises
    .map((x) => ({ name: x.name, line: setsLine(x.sets) }))
    .filter((x) => x.line)
    .slice(0, 2);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(`/workout/${entry.id}`)}
      style={styles.diaryLine}
    >
      <Text variant="secondary" style={styles.strong}>
        {entry.name} {entry.status === "in_progress" ? "· ● in progress" : ""}
      </Text>
      <Text variant="caption" color="textSecondary">
        {dayLabel(entry.date)}
        {top.length > 0
          ? ` · ${top.map((x) => `${x.name} ${x.line}`).join(" · ")}`
          : " · no sets yet"}
      </Text>
    </Pressable>
  );
}

function LogChooser({
  mode,
  todayTemplateId,
  templates,
  starting,
  onStart,
  onConditioning,
  onClose,
  date,
  today,
  onDate,
}: {
  mode: "open" | "conditioning";
  todayTemplateId: string | null;
  templates: readonly WorkoutTemplate[];
  starting: string | null;
  onStart: (templateId: string) => void;
  onConditioning: () => void;
  onClose: () => void;
  date: string;
  today: string;
  onDate: (iso: string) => void;
}) {
  const colors = useColors();
  const dateOk = isValidDate(date, today);
  const ordered = [...templates].sort(
    (a, b) =>
      Number(b.id === todayTemplateId) - Number(a.id === todayTemplateId),
  );

  return (
    <Card style={styles.panel}>
      <SectionHead
        title={
          mode === "conditioning" ? "Log a session" : "What are you logging?"
        }
        trailing={
          <Button
            label="Close"
            variant="ghost"
            size="small"
            onPress={onClose}
          />
        }
      />
      <DateField label="When?" value={date} onChange={onDate} today={today} />
      {!dateOk ? null : mode === "open" ? (
        <View style={styles.options}>
          {ordered.map((t) => (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityLabel={`Log ${t.name}`}
              disabled={!dateOk}
              onPress={() => onStart(t.id)}
              style={({ pressed }) => [
                styles.option,
                {
                  borderColor:
                    t.id === todayTemplateId
                      ? colors.brandPrimary
                      : colors.borderPrimary,
                  borderWidth: t.id === todayTemplateId ? 2 : 1,
                  backgroundColor: pressed
                    ? colors.surfaceSecondary
                    : colors.surfacePrimary,
                },
              ]}
            >
              <Text variant="cardHeading">{t.name}</Text>
              <Text variant="caption" color="textSecondary">
                {t.id === todayTemplateId ? "● Planned today · " : ""}
                {t.exercises.length} exercises
              </Text>
              {starting === t.id ? (
                <Text variant="caption" color="textSecondary">
                  Opening…
                </Text>
              ) : null}
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log boxing, BJJ or a run"
            onPress={onConditioning}
            style={({ pressed }) => [
              styles.option,
              {
                borderColor: colors.borderPrimary,
                borderWidth: 1,
                backgroundColor: pressed
                  ? colors.surfaceSecondary
                  : colors.surfacePrimary,
              },
            ]}
          >
            <Text variant="cardHeading">Boxing, BJJ or a run</Text>
            <Text variant="caption" color="textSecondary">
              Activity, minutes, intensity
            </Text>
          </Pressable>
        </View>
      ) : (
        <ConditioningForm date={date} onDone={onClose} />
      )}
    </Card>
  );
}

function ConditioningForm({
  date,
  onDone,
}: {
  date: string;
  onDone: () => void;
}) {
  const log = useLogConditioning();
  const [activity, setActivity] = useState<ConditioningActivity>("boxing");
  const [minutes, setMinutes] = useState("60");
  const [intensity, setIntensity] = useState<Intensity>("moderate");
  const parsed = Number(minutes);
  const valid = Number.isInteger(parsed) && parsed > 0 && parsed <= 600;

  return (
    <View style={styles.form}>
      <Select
        label="Activity"
        value={activity}
        onChange={setActivity}
        options={ACTIVITIES}
      />
      <View style={styles.field}>
        <Input
          label="Minutes"
          numeric
          value={minutes}
          onChangeText={setMinutes}
        />
      </View>
      <Select
        label="Intensity"
        value={intensity}
        onChange={setIntensity}
        options={INTENSITIES}
      />
      <Button
        pill
        label="Log session"
        disabled={!valid}
        loading={log.isPending}
        onPress={() =>
          log.mutate(
            { date, activity, minutes: parsed, intensity },
            { onSuccess: onDone },
          )
        }
        style={styles.start}
      />
      {!valid && minutes !== "" ? (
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
  column: { gap: space[4] },
  ringWrap: { alignItems: "center", gap: space[1] },
  focus: {
    borderRadius: radius.lg,
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    gap: 2,
  },
  nextRow: { gap: 2, paddingVertical: space[2] },
  nextDate: {
    fontFamily: fontFamily.semibold,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  strong: { fontFamily: fontFamily.semibold },
  diaryLine: {
    gap: 2,
    paddingVertical: space[2],
    minHeight: 44,
    justifyContent: "center",
  },
  template: { gap: 0, paddingBottom: space[2] },
  lift: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space[4],
    gap: space[1],
    minHeight: 104,
  },
  liftRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[2],
  },
  liftEmpty: {
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  planExercise: { minHeight: 32, justifyContent: "center" },
  options: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  option: {
    borderRadius: radius.lg,
    padding: space[4],
    gap: 2,
    minWidth: 180,
    minHeight: 72,
  },
  form: { gap: space[2] },
  field: { width: 140 },
  start: { alignSelf: "flex-start" },
});
