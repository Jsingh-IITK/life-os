import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ExercisePicker } from '@/components/fitness/ExercisePicker';
import { Badge, Button, Card, ErrorState, Input, LoadingState, Screen, SectionHead, Select, Text } from '@/components/ui';
import { useColors } from '@/design/theme';
import { fontFamily, space } from '@/design/tokens';
import {
  type PlanDay,
  type SessionKind,
  type TemplateExercise,
  type WorkoutTemplate,
  prescriptionError,
  useAddTemplateExercise,
  useRemoveTemplateExercise,
  useSetPlanDay,
  useTrainingPlan,
  useUpdateTemplateExercise,
  useWorkoutTemplates,
  WEEKDAY_NAMES,
} from '@/lib/queries/fitness';

/**
 * Editing the plan. Two promises hold, both enforced by the database:
 * a change to the week applies from today (set_plan_day starts a new plan
 * version, so past days keep the plan they were judged against), and a
 * change to a workout affects future sessions only (sessions snapshot their
 * template when started).
 */

const KINDS: { value: SessionKind; label: string }[] = [
  { value: 'gym', label: 'Gym' },
  { value: 'striking', label: 'Striking' },
  { value: 'optional', label: 'Optional' },
  { value: 'recovery', label: 'Rest' },
];

const DEFAULT_LABEL: Record<SessionKind, string> = {
  gym: 'Gym',
  striking: 'Striking',
  optional: 'Optional',
  recovery: 'Rest / Recovery',
};

export default function PlanEditorScreen() {
  const plan = useTrainingPlan();
  const templates = useWorkoutTemplates();

  if (plan.isPending || templates.isPending) {
    return (
      <Screen eyebrow="FITNESS" title="Edit plan">
        <LoadingState label="Loading your plan…" />
      </Screen>
    );
  }
  if (plan.isError || templates.isError) {
    return (
      <Screen eyebrow="FITNESS" title="Edit plan">
        <ErrorState
          message={(plan.error ?? templates.error)?.message ?? 'Could not load the plan.'}
          onRetry={() => {
            void plan.refetch();
            void templates.refetch();
          }}
        />
      </Screen>
    );
  }

  const days = plan.data.days;

  return (
    <Screen
      eyebrow="FITNESS"
      title="Edit plan"
      subtitle="Changes apply from today. Past days and past workouts keep exactly what they were.">
      <Card style={styles.panel}>
        <SectionHead title="Your week" subtitle="What each day is for" />
        {Array.from({ length: 7 }, (_, i) => i + 1).map((weekday) => (
          <DayEditor
            key={weekday}
            weekday={weekday}
            day={days.find((d) => d.weekday === weekday)}
            templates={templates.data}
          />
        ))}
      </Card>

      {templates.data.map((t) => (
        <TemplateEditor key={t.id} template={t} />
      ))}
    </Screen>
  );
}

function DayEditor({
  weekday,
  day,
  templates,
}: {
  weekday: number;
  day: PlanDay | undefined;
  templates: readonly WorkoutTemplate[];
}) {
  const colors = useColors();
  const save = useSetPlanDay();
  const [kind, setKind] = useState<SessionKind>(day?.kind ?? 'recovery');
  const [templateId, setTemplateId] = useState(day?.templateId ?? templates[0]?.id ?? '');
  const [label, setLabel] = useState(day?.label ?? DEFAULT_LABEL[day?.kind ?? 'recovery']);
  const [saved, setSaved] = useState(false);

  const changed =
    kind !== (day?.kind ?? 'recovery') ||
    label.trim() !== (day?.label ?? '') ||
    (kind === 'gym' && templateId !== (day?.templateId ?? ''));
  const valid = label.trim().length > 0 && (kind !== 'gym' || templateId !== '');

  const chooseKind = (next: SessionKind) => {
    setKind(next);
    setSaved(false);
    // Keep a custom label; otherwise follow the new day type.
    if (next === 'gym') {
      const t = templates.find((x) => x.id === templateId);
      if (t) setLabel(t.name);
    } else if (!label.trim() || Object.values(DEFAULT_LABEL).includes(label) || templates.some((t) => t.name === label)) {
      setLabel(DEFAULT_LABEL[next]);
    }
  };

  return (
    <View style={[styles.day, { borderColor: colors.borderPrimary }]}>
      <Text variant="cardHeading" style={styles.dayName}>
        {WEEKDAY_NAMES[weekday - 1]}
      </Text>
      <View style={styles.dayFields}>
        <Select label="Type" value={kind} onChange={chooseKind} options={KINDS} />
        {kind === 'gym' ? (
          <Select
            label="Workout"
            value={templateId}
            onChange={(id) => {
              setTemplateId(id);
              setSaved(false);
              const t = templates.find((x) => x.id === id);
              if (t) setLabel(t.name);
            }}
            options={templates.map((t) => ({ value: t.id, label: t.name }))}
          />
        ) : null}
        <View style={styles.labelField}>
          <Input
            label="Name"
            value={label}
            onChangeText={(v) => {
              setLabel(v);
              setSaved(false);
            }}
          />
        </View>
        <View style={styles.row}>
          <Button
            label="Save day"
            size="small"
            disabled={!changed || !valid}
            loading={save.isPending}
            accessibilityLabel={`Save ${WEEKDAY_NAMES[weekday - 1]}`}
            onPress={() =>
              save.mutate(
                { weekday, kind, label: label.trim(), templateId: kind === 'gym' ? templateId : null },
                { onSuccess: () => setSaved(true) },
              )
            }
          />
          {saved && !changed ? <Badge label="✓ Saved from today" tone="success" /> : null}
        </View>
        {save.isError ? (
          <Text variant="caption" color="danger">
            {save.error.message}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function TemplateEditor({ template }: { template: WorkoutTemplate }) {
  const [adding, setAdding] = useState(false);
  const add = useAddTemplateExercise();
  const nextOrder = template.exercises.reduce((m, e) => Math.max(m, e.orderIndex), 0) + 1;

  return (
    <Card style={styles.panel}>
      <SectionHead
        title={template.name}
        subtitle={`${template.exercises.length} exercises · ${template.exercises.reduce((n, e) => n + e.targetSets, 0)} working sets`}
      />
      {template.exercises.map((e) => (
        <TemplateExerciseRow key={e.id} exercise={e} />
      ))}
      {adding ? (
        <ExercisePicker
          exclude={template.exercises.map((e) => e.exerciseId)}
          busy={add.isPending}
          error={add.isError ? add.error.message : null}
          confirmLabel={`Add to ${template.name}`}
          onPick={(exercise, prescription) =>
            add.mutate(
              { templateId: template.id, exercise, orderIndex: nextOrder, ...prescription },
              { onSuccess: () => setAdding(false) },
            )
          }
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button
          label={`＋ Add exercise to ${template.name}`}
          variant="secondary"
          size="small"
          onPress={() => setAdding(true)}
          style={styles.left}
        />
      )}
    </Card>
  );
}

function TemplateExerciseRow({ exercise }: { exercise: TemplateExercise }) {
  const colors = useColors();
  const update = useUpdateTemplateExercise();
  const remove = useRemoveTemplateExercise();
  const [sets, setSets] = useState(String(exercise.targetSets));
  const [repMin, setRepMin] = useState(String(exercise.repMin));
  const [repMax, setRepMax] = useState(String(exercise.repMax));

  const next = {
    targetSets: Number(sets),
    repMin: Number(repMin),
    repMax: Number(repMax),
    restSeconds: exercise.restSeconds,
  };
  const changed =
    next.targetSets !== exercise.targetSets || next.repMin !== exercise.repMin || next.repMax !== exercise.repMax;
  const problem = changed ? prescriptionError(next) : null;

  return (
    <View style={[styles.exercise, { borderColor: colors.borderPrimary }]}>
      <Text variant="secondary" style={styles.exerciseName}>
        {exercise.name}
      </Text>
      <View style={styles.row}>
        <View style={styles.small}>
          <Input label="Sets" numeric value={sets} onChangeText={setSets} accessibilityLabel={`${exercise.name} sets`} />
        </View>
        <View style={styles.small}>
          <Input label="Reps from" numeric value={repMin} onChangeText={setRepMin} accessibilityLabel={`${exercise.name} reps from`} />
        </View>
        <View style={styles.small}>
          <Input label="Reps to" numeric value={repMax} onChangeText={setRepMax} accessibilityLabel={`${exercise.name} reps to`} />
        </View>
        <Button
          label="Save"
          size="small"
          disabled={!changed || problem !== null}
          loading={update.isPending}
          accessibilityLabel={`Save ${exercise.name}`}
          onPress={() => update.mutate({ id: exercise.id, ...next })}
        />
        <Button
          label="Remove"
          variant="ghost"
          size="small"
          loading={remove.isPending}
          accessibilityLabel={`Remove ${exercise.name} from this workout`}
          onPress={() => remove.mutate(exercise.id)}
        />
      </View>
      {problem ? (
        <Text variant="caption" color="danger">
          {problem}
        </Text>
      ) : null}
      {update.isError || remove.isError ? (
        <Text variant="caption" color="danger">
          {(update.error ?? remove.error)?.message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[3] },
  day: { borderTopWidth: 1, paddingTop: space[3], gap: space[2], flexDirection: 'row', flexWrap: 'wrap' },
  dayName: { width: 56, fontFamily: fontFamily.semibold },
  dayFields: { flex: 1, minWidth: 260, gap: space[2] },
  labelField: { maxWidth: 320 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], alignItems: 'flex-end' },
  small: { width: 100 },
  exercise: { borderTopWidth: 1, paddingTop: space[3], gap: space[2] },
  exerciseName: { fontFamily: fontFamily.semibold },
  left: { alignSelf: 'flex-start' },
});
