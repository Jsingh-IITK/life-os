import { Measures, Progression, Records, type Grams } from '@life-os/fitness-core';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  LoadingState,
  Screen,
  SectionHead,
  Text,
} from '@/components/ui';
import { space } from '@/design/tokens';
import {
  learnedStep,
  useCompleteSession,
  useDeleteSet,
  useExerciseHistory,
  useLogSet,
  useWorkoutSession,
  type SessionExercise,
  type WorkoutSessionDetail,
} from '@/lib/queries/fitness';

/**
 * Logging a workout, set by set. Functional first version; the visual design
 * follows later (docs/design/DIRECTION_B.md Step 6).
 *
 * Every figure here comes from fitness-core: volume, last time, the next
 * target (double progression) and new personal records. The screen does no
 * training arithmetic of its own.
 */

/** A logged set in the shape the engines read. */
function toLogged(session: WorkoutSessionDetail, exercise: SessionExercise): Records.LoggedSet[] {
  return exercise.sets.map((s) => ({
    sessionId: session.id,
    performedOn: session.performedOn,
    setIndex: s.setIndex,
    weight: s.weight,
    assistance: s.assistance,
    reps: Measures.reps(s.reps),
    rir: s.rir,
    isWarmup: s.isWarmup,
  }));
}

const load = (s: Records.LoggedSet) => Measures.formatWeight(Records.effectiveLoad(s));

function prescription(e: SessionExercise): string {
  const reps = e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`;
  return `${e.targetSets} × ${reps} · rest ${Measures.formatDuration(Measures.seconds(e.restSeconds))}`;
}

/** "60kg × 10, 10, 9" for the most recent earlier session. */
function lastTime(history: readonly Records.LoggedSet[]): string | null {
  const working = Records.chronological(history.filter(Records.isWorkingSet));
  const last = working[working.length - 1];
  if (!last) return null;
  const sets = working.filter((s) => s.sessionId === last.sessionId);
  const byLoad = new Map<string, number[]>();
  for (const s of sets) byLoad.set(load(s), [...(byLoad.get(load(s)) ?? []), s.reps]);
  return [...byLoad.entries()].map(([l, reps]) => `${l} × ${reps.join(', ')}`).join(' · ') + ` (${last.performedOn})`;
}

function aimFor(exercise: SessionExercise, history: readonly Records.LoggedSet[]): string | null {
  const step = learnedStep(history);
  const suggestion = Progression.suggestNext(
    { targetSets: exercise.targetSets, repMin: Measures.reps(exercise.repMin), repMax: Measures.reps(exercise.repMax) },
    history,
    // The engine needs a step to compute a new load; without a learned one
    // the load change is described in words and no number is shown.
    step ?? Measures.grams(1),
  );
  switch (suggestion.action) {
    case 'establish':
      return null;
    case 'increase':
      return step
        ? `Aim for ${Measures.formatWeight(suggestion.load)} × ${suggestion.targetReps}: you hit the top of the range on every set last time.`
        : `Add weight and aim for ${suggestion.targetReps} reps: you hit the top of the range on every set last time.`;
    case 'decrease':
      return step
        ? `Drop to ${Measures.formatWeight(suggestion.load)} × ${suggestion.targetReps}: two sessions below the range at this weight.`
        : `Drop the weight a step: two sessions below the range at this weight.`;
    case 'hold': {
      const at = Measures.formatWeight(suggestion.load);
      const range = exercise.repMin === exercise.repMax ? `${exercise.repMin}` : `${exercise.repMin}–${exercise.repMax}`;
      switch (suggestion.reason) {
        case 'too_few_sets':
          return `Stay at ${at} and complete all ${exercise.targetSets} sets of ${range} reps.`;
        case 'below_range_once':
          return `Stay at ${at} and aim for at least ${suggestion.targetReps} reps on every set.`;
        case 'building_reps':
          return `Stay at ${at} and aim for ${suggestion.targetReps} reps per set.`;
      }
    }
  }
}

function recordText(r: Records.NewRecord): string {
  switch (r.kind) {
    case 'heaviest':
      return `New heaviest: ${Measures.formatWeight(r.current.load)} (was ${Measures.formatWeight(r.previous)})`;
    case 'estimated_one_rep_max':
      return `New estimated 1RM: ${Measures.formatWeight(r.current.estimate)} (Epley, an estimate)`;
    case 'session_volume':
      return `Most volume in a session: ${Measures.formatVolume(r.current.volume)}`;
    case 'reps_at_load':
      return `Most reps at ${Measures.formatWeight(r.current.load)}: ${r.current.reps} (was ${r.previous})`;
  }
}

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = typeof id === 'string' ? id : '';
  const session = useWorkoutSession(sessionId);
  const complete = useCompleteSession(sessionId);
  const exerciseIds = useMemo(() => (session.data?.exercises ?? []).map((e) => e.exerciseId), [session.data]);
  const history = useExerciseHistory(exerciseIds, sessionId);

  if (session.isPending) {
    return (
      <Screen eyebrow="WORKOUT" title="Loading…">
        <LoadingState label="Loading session…" />
      </Screen>
    );
  }

  if (session.isError) {
    return (
      <Screen eyebrow="WORKOUT" title="Workout">
        <ErrorState message={session.error.message} onRetry={() => void session.refetch()} />
      </Screen>
    );
  }

  const s = session.data;
  const editable = s.status === 'in_progress';
  const allSets = s.exercises.flatMap((e) => toLogged(s, e));
  const working = allSets.filter(Records.isWorkingSet);
  const volume = Measures.totalVolume(working.map((x) => ({ weight: Records.effectiveLoad(x), reps: x.reps })));
  const prescribed = s.exercises.reduce((n, e) => n + e.targetSets, 0);

  return (
    <Screen
      eyebrow={s.performedOn}
      title={s.name}
      subtitle={`${working.length} of ${prescribed} working sets · ${Measures.formatVolume(volume)} volume`}>
      {history.isError ? (
        <Text variant="caption" color="textSecondary">
          Past sessions could not be loaded, so targets and records are not shown.
        </Text>
      ) : null}

      {s.exercises.map((exercise) => (
        <ExerciseCard
          key={exercise.id}
          session={s}
          exercise={exercise}
          editable={editable}
          history={history.data?.[exercise.exerciseId] ?? []}
          historyReady={history.isSuccess}
        />
      ))}

      <Card style={styles.panel}>
        {s.status === 'completed' ? (
          <Badge label="✓ Completed" tone="success" />
        ) : s.status === 'skipped' ? (
          <Badge label="– Skipped" tone="neutral" />
        ) : (
          <>
            <Button
              label="Finish workout"
              loading={complete.isPending}
              disabled={working.length === 0}
              onPress={() => complete.mutate()}
            />
            {working.length === 0 ? (
              <Text variant="caption" color="textSecondary">
                Log at least one working set to finish this session.
              </Text>
            ) : null}
            {complete.isError ? (
              <Text variant="caption" color="danger">
                {complete.error.message}
              </Text>
            ) : null}
          </>
        )}
      </Card>
    </Screen>
  );
}

function ExerciseCard({
  session,
  exercise,
  editable,
  history,
  historyReady,
}: {
  session: WorkoutSessionDetail;
  exercise: SessionExercise;
  editable: boolean;
  history: Records.LoggedSet[];
  historyReady: boolean;
}) {
  const log = useLogSet(session.id);
  const remove = useDeleteSet(session.id);

  const logged = toLogged(session, exercise);
  const done = logged.filter(Records.isWorkingSet).length;
  const records = historyReady ? Records.newRecords(history, logged) : [];
  const previous = historyReady ? lastTime(history) : null;
  const target = historyReady ? aimFor(exercise, history) : null;

  // Pre-fill from the last set logged now, else the last working load before.
  const lastNow = exercise.sets[exercise.sets.length - 1];
  const [kg, setKg] = useState(lastNow ? Measures.toKilograms(lastNow.weight) : '');
  const [reps, setReps] = useState(lastNow ? String(lastNow.reps) : '');
  const [warmup, setWarmup] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const submit = () => {
    let weight: Grams;
    try {
      weight = Measures.fromKilograms(kg === '' ? '0' : kg);
    } catch {
      setFormError('Weight must be in kg, up to 3 decimals (e.g. 22.5).');
      return;
    }
    const repCount = Number(reps);
    if (!Number.isInteger(repCount) || repCount < 0 || repCount > 1000) {
      setFormError('Reps must be a whole number.');
      return;
    }
    setFormError(null);
    const nextIndex = exercise.sets.reduce((m, x) => Math.max(m, x.setIndex), 0) + 1;
    log.mutate(
      { sessionExerciseId: exercise.id, weight, reps: repCount, rir: null, isWarmup: warmup, setIndex: nextIndex },
      { onSuccess: () => setWarmup(false) },
    );
  };

  let workingNumber = 0;

  return (
    <Card style={styles.panel}>
      <SectionHead
        title={exercise.name}
        subtitle={prescription(exercise)}
        trailing={
          <Badge
            label={done >= exercise.targetSets ? `✓ ${done}/${exercise.targetSets}` : `${done}/${exercise.targetSets}`}
            tone={done >= exercise.targetSets ? 'success' : 'neutral'}
          />
        }
      />

      {previous ? (
        <Text variant="caption" color="textSecondary">
          Last time: {previous}
        </Text>
      ) : historyReady ? (
        <Text variant="caption" color="textSecondary">
          First time logging this. Today sets your baseline.
        </Text>
      ) : null}
      {target ? (
        <Text variant="caption" color="textSecondary">
          {target}
        </Text>
      ) : null}

      {exercise.sets.length === 0 ? (
        <Text variant="caption" color="textSecondary">
          No sets logged.
        </Text>
      ) : (
        exercise.sets.map((set, i) => {
          if (!set.isWarmup) workingNumber += 1;
          return (
            <View key={set.id} style={styles.setRow}>
              <Text variant="secondary" tabular>
                {set.isWarmup ? 'W' : String(workingNumber)}
                {'  '}
                {Measures.formatWeight(set.weight)} × {set.reps}
              </Text>
              {set.isWarmup ? <Badge label="Warm-up" /> : null}
              {editable ? (
                <Button
                  label="Remove"
                  variant="ghost"
                  size="small"
                  accessibilityLabel={`Remove set ${i + 1} of ${exercise.name}`}
                  loading={remove.isPending && remove.variables === set.id}
                  onPress={() => remove.mutate(set.id)}
                />
              ) : null}
            </View>
          );
        })
      )}

      {records.map((r) => (
        <Badge key={r.kind + recordText(r)} label={`★ ${recordText(r)}`} tone="success" />
      ))}

      {editable ? (
        <View style={styles.form}>
          <View style={styles.field}>
            <Input label="kg" numeric value={kg} onChangeText={setKg} placeholder="0 = bodyweight" />
          </View>
          <View style={styles.field}>
            <Input label="Reps" numeric value={reps} onChangeText={setReps} />
          </View>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: warmup }}
            aria-checked={warmup}
            accessibilityLabel="Warm-up set"
            onPress={() => setWarmup((w) => !w)}
            style={styles.toggle}>
            <Badge label={warmup ? '✓ Warm-up' : 'Warm-up'} tone={warmup ? 'info' : 'neutral'} />
          </Pressable>
          <Button
            label="Log set"
            size="small"
            accessibilityLabel={`Log set for ${exercise.name}`}
            loading={log.isPending}
            disabled={reps === ''}
            onPress={submit}
          />
        </View>
      ) : null}

      {formError ?? (log.isError ? log.error.message : null) ? (
        <Text variant="caption" color="danger">
          {formError ?? log.error?.message}
        </Text>
      ) : null}
      {remove.isError ? (
        <Text variant="caption" color="danger">
          {remove.error.message}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[2] },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  form: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2], flexWrap: 'wrap' },
  field: { width: 110 },
  toggle: { paddingBottom: space[2], minHeight: 44, justifyContent: 'flex-end' },
});
