import { Measures, Records } from '@life-os/fitness-core';
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge, Card, ErrorState, LoadingState, Screen, SectionHead, Text } from '@/components/ui';
import { fontFamily, space } from '@/design/tokens';
import { dayLabel, formatEstimate, nextTarget, setsLine, volumeOf } from '@/lib/fitness-format';
import { useExercise, useExerciseHistory } from '@/lib/queries/fitness';

/**
 * One exercise over time: what to lift next, personal records, and every
 * session with its change from the one before. This is where progressive
 * overload is visible. Every figure comes from fitness-core.
 */
export default function ExerciseProgressScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exerciseId = typeof id === 'string' ? id : '';
  const exercise = useExercise(exerciseId);
  const history = useExerciseHistory(exerciseId ? [exerciseId] : []);

  if (exercise.isPending || history.isPending) {
    return (
      <Screen eyebrow="EXERCISE" title="Loading…">
        <LoadingState label="Loading history…" />
      </Screen>
    );
  }
  if (exercise.isError || history.isError) {
    return (
      <Screen eyebrow="EXERCISE" title="Exercise">
        <ErrorState
          message={(exercise.error ?? history.error)?.message ?? 'Could not load this exercise.'}
          onRetry={() => {
            void exercise.refetch();
            void history.refetch();
          }}
        />
      </Screen>
    );
  }

  const sets = history.data[exerciseId] ?? [];
  const prescription = exercise.data.prescription;
  const records = Records.personalRecords(sets);
  const target = prescription ? nextTarget(prescription, sets) : null;

  // One entry per session, oldest first so each can be compared with the one before.
  const bySession = new Map<string, Records.LoggedSet[]>();
  for (const s of Records.chronological(sets)) {
    bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s]);
  }
  const sessions = [...bySession.values()]
    .map((list) => {
      const working = list.filter(Records.isWorkingSet);
      const top = Records.personalRecords(list).heaviest;
      return { date: list[0]!.performedOn, list, working, top };
    })
    .filter((s) => s.working.length > 0);

  const rows = sessions
    .map((s, i) => {
      const prev = sessions[i - 1];
      // Reps done at the session's top load: same weight with more reps is
      // progress too, and must not read as standing still.
      const repsAt = (x: typeof s) =>
        x.top ? x.working.filter((w) => Records.effectiveLoad(w) === x.top!.load).reduce((n, w) => n + w.reps, 0) : 0;
      let change: { label: string; tone: 'success' | 'warning' | 'neutral' } | null = null;
      if (s.top && prev?.top) {
        if (s.top.load > prev.top.load) {
          change = { label: `▲ +${Measures.formatWeight(Measures.grams(s.top.load - prev.top.load))}`, tone: 'success' };
        } else if (s.top.load < prev.top.load) {
          change = { label: `▼ −${Measures.formatWeight(Measures.grams(prev.top.load - s.top.load))}`, tone: 'warning' };
        } else {
          const diff = repsAt(s) - repsAt(prev);
          const at = Measures.formatWeight(s.top.load);
          change =
            diff > 0
              ? { label: `▲ ${at} · +${diff} rep${diff === 1 ? '' : 's'}`, tone: 'success' }
              : diff < 0
                ? { label: `▼ ${at} · ${diff} rep${diff === -1 ? '' : 's'}`, tone: 'warning' }
                : { label: `= ${at} · same reps`, tone: 'neutral' };
        }
      }
      return { ...s, change };
    })
    .reverse();

  const subtitle = prescription
    ? `Usually ${prescription.targetSets} × ${prescription.repMin === prescription.repMax ? prescription.repMin : `${prescription.repMin}–${prescription.repMax}`}${prescription.template ? ` in ${prescription.template}` : ''}`
    : undefined;

  return (
    <Screen eyebrow="EXERCISE" title={exercise.data.name} subtitle={subtitle}>
      <Card style={styles.panel}>
        <SectionHead title="Next time" />
        <Text variant="secondary">
          {target ?? (sessions.length === 0 ? 'Log this exercise once and a target appears here.' : 'Keep logging to get a target.')}
        </Text>
      </Card>

      <Card style={styles.panel}>
        <SectionHead title="Personal records" subtitle="From finished workouts" />
        {records.heaviest ? (
          <View style={styles.records}>
            <Record
              label="Heaviest weight"
              value={Measures.formatWeight(records.heaviest.load)}
              date={records.heaviest.performedOn}
              note="first lifted"
            />
            {(() => {
              // Most reps ever at the heaviest weight: the record that moves while the weight holds.
              const best = records.repsAtLoad.get(records.heaviest.load);
              return best ? (
                <Record
                  label="Best at that weight"
                  value={`${Measures.formatWeight(best.load)} × ${best.reps}`}
                  date={best.performedOn}
                />
              ) : null;
            })()}
            {records.bestEstimatedOneRepMax ? (
              <Record
                label="Estimated 1RM (Epley)"
                value={formatEstimate(records.bestEstimatedOneRepMax.estimate)}
                date={records.bestEstimatedOneRepMax.performedOn}
              />
            ) : null}
            {records.bestSessionVolume ? (
              <Record
                label="Most volume in a session"
                value={Measures.formatVolume(records.bestSessionVolume.volume)}
                date={records.bestSessionVolume.performedOn}
              />
            ) : null}
          </View>
        ) : (
          <Text variant="caption" color="textSecondary">
            No finished workouts with this exercise yet.
          </Text>
        )}
      </Card>

      <Card style={styles.panel}>
        <SectionHead title="History" subtitle="Each session, newest first, compared with the one before" />
        {rows.length === 0 ? (
          <Text variant="caption" color="textSecondary">
            Nothing logged yet.
          </Text>
        ) : (
          rows.map((r) => (
            <View key={r.date + r.list[0]!.sessionId} style={styles.session}>
              <View style={styles.sessionHead}>
                <Text variant="secondary" style={styles.date}>
                  {dayLabel(r.date)}
                </Text>
                {r.change ? <Badge label={r.change.label} tone={r.change.tone} /> : <Badge label="First session" />}
              </View>
              <Text variant="secondary" tabular>
                {setsLine(r.list)}
              </Text>
              <Text variant="caption" color="textSecondary">
                {volumeOf(r.list)} volume
              </Text>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

function Record({ label, value, date, note }: { label: string; value: string; date: string; note?: string }) {
  return (
    <View style={styles.record}>
      <Text variant="caption" color="textSecondary">
        {label}
      </Text>
      <Text variant="sectionHeading" tabular>
        {value}
      </Text>
      <Text variant="caption" color="textSecondary">
        {note ? `${note} ` : ''}
        {dayLabel(date)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[2] },
  records: { flexDirection: 'row', flexWrap: 'wrap', gap: space[5] },
  record: { gap: 2, minWidth: 140 },
  session: { gap: 2, paddingVertical: space[2] },
  sessionHead: { flexDirection: 'row', alignItems: 'center', gap: space[2], justifyContent: 'space-between' },
  date: { fontFamily: fontFamily.semibold },
});
