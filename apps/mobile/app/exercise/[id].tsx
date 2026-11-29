import { Measures, Progress, Records } from '@life-os/fitness-core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ColumnChart, LineChart } from '@/components/charts';
import { Button, Card, ErrorState, Grid, LoadingState, Metric, Screen, SectionHead, Text } from '@/components/ui';
import { fontFamily, space } from '@/design/tokens';
import { dayLabel, formatEstimate, kg, nextTarget, setsLine, shortDay, volumeLabel } from '@/lib/fitness-format';
import { useExercise, useExerciseHistory } from '@/lib/queries/fitness';

/**
 * One exercise over time, as pictures: the top set's weight, the reps done
 * at it against the target range, and volume, per session. Every figure is
 * from fitness-core's Progress series; this screen only draws them.
 */
export default function ExerciseProgressScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exerciseId = typeof id === 'string' ? id : '';
  const exercise = useExercise(exerciseId);
  const history = useExerciseHistory(exerciseId ? [exerciseId] : []);
  const [showSessions, setShowSessions] = useState(false);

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
  const series = Progress.sessionSeries(sets);
  const records = Records.personalRecords(sets);
  const first = series[0];
  const last = series[series.length - 1];
  const target = prescription ? nextTarget(prescription, sets) : null;
  const range = prescription
    ? prescription.repMin === prescription.repMax
      ? `${prescription.repMin}`
      : `${prescription.repMin}–${prescription.repMax}`
    : null;

  const sinceFirst = first && last && series.length > 1 ? Progress.change(first, last) : null;
  const delta = sinceFirst
    ? sinceFirst.load !== 0
      ? { text: `${sinceFirst.load > 0 ? '▲ +' : '▼ −'}${kg(Math.abs(sinceFirst.load))} since first`, tone: sinceFirst.load > 0 ? ('up' as const) : ('down' as const) }
      : sinceFirst.repsAtSameLoad
        ? {
            text: `${sinceFirst.repsAtSameLoad > 0 ? '▲ +' : '▼ '}${sinceFirst.repsAtSameLoad} reps since first`,
            tone: sinceFirst.repsAtSameLoad > 0 ? ('up' as const) : ('down' as const),
          }
        : { text: '= no change', tone: 'flat' as const }
    : null;

  const subtitle = prescription
    ? `${prescription.targetSets} × ${range}${prescription.template ? ` · ${prescription.template}` : ''}`
    : undefined;

  if (!last) {
    return (
      <Screen eyebrow="EXERCISE" title={exercise.data.name} subtitle={subtitle}>
        <Card style={styles.panel}>
          <Text variant="cardHeading">No sessions yet</Text>
          <Text variant="secondary" color="textSecondary">
            Finish a workout with this exercise and its progress appears here.
          </Text>
        </Card>
      </Screen>
    );
  }

  const weightSummary =
    series.length > 1
      ? `Top set weight over ${series.length} sessions, from ${kg(first!.topLoad)} to ${kg(last.topLoad)}.`
      : `One session so far, at ${kg(last.topLoad)}.`;

  return (
    <Screen eyebrow="EXERCISE" title={exercise.data.name} subtitle={subtitle}>
      <Grid columns={3}>
        <Metric
          label="Top set"
          value={`${kg(last.topLoad)} × ${last.bestRepsAtTop}`}
          delta={delta?.text}
          deltaTone={delta?.tone}
          trend={series.map((p) => p.topLoad)}
        />
        <Metric
          label="Est. 1RM"
          estimate
          value={records.bestEstimatedOneRepMax ? formatEstimate(records.bestEstimatedOneRepMax.estimate) : '—'}
          footnote={records.bestEstimatedOneRepMax ? `Best, ${shortDay(records.bestEstimatedOneRepMax.performedOn)}` : undefined}
          trend={series.map((p) => p.bestE1rm)}
        />
        <Metric
          label="Heaviest"
          value={records.heaviest ? kg(records.heaviest.load) : '—'}
          footnote={records.heaviest ? `First on ${shortDay(records.heaviest.performedOn)}` : undefined}
        />
      </Grid>

      {target ? (
        <Card style={styles.next}>
          <Text variant="caption" color="textSecondary" style={styles.nextLabel}>
            NEXT TIME
          </Text>
          <Text variant="secondary" style={styles.strong}>
            {target}
          </Text>
        </Card>
      ) : null}

      {series.length > 1 ? (
        <>
          <Card style={styles.panel}>
            <SectionHead title="Weight" />
            <LineChart
              points={series.map((p) => ({ label: shortDay(p.date), value: p.topLoad }))}
              format={kg}
              seriesLabel="Top set"
              accessibilityLabel={weightSummary}
            />
          </Card>

          <Grid columns={2}>
            <Card style={styles.panel}>
              <SectionHead title="Reps at top weight" />
              <ColumnChart
                columns={series.map((p) => ({
                  label: shortDay(p.date),
                  title: `${dayLabel(p.date)} at ${kg(p.topLoad)}`,
                  value: p.repsAtTop,
                }))}
                format={(v) => `${Math.round(v)}`}
                band={
                  prescription
                    ? {
                        from: prescription.repMin * prescription.targetSets,
                        to: prescription.repMax * prescription.targetSets,
                        label: 'target',
                      }
                    : undefined
                }
                accessibilityLabel={`Total reps at the top weight per session, latest ${last.repsAtTop}${prescription ? `, target ${prescription.repMin * prescription.targetSets} to ${prescription.repMax * prescription.targetSets}` : ''}.`}
              />
            </Card>
            <Card style={styles.panel}>
              <SectionHead title="Volume" />
              <ColumnChart
                columns={series.map((p) => ({ label: shortDay(p.date), title: dayLabel(p.date), value: p.volume }))}
                format={volumeLabel}
                accessibilityLabel={`Volume per session, latest ${volumeLabel(last.volume)}.`}
              />
            </Card>
          </Grid>
        </>
      ) : (
        <Text variant="caption" color="textSecondary">
          Charts appear after a second session.
        </Text>
      )}

      <Card style={styles.panel}>
        <SectionHead
          title="Sessions"
          trailing={
            <Button
              label={showSessions ? 'Hide' : `Show ${series.length}`}
              variant="ghost"
              size="small"
              onPress={() => setShowSessions((v) => !v)}
            />
          }
        />
        {showSessions
          ? [...series].reverse().map((p) => {
              const sessionSets = sets.filter((s) => s.sessionId === p.sessionId);
              return (
                <View key={p.sessionId} style={styles.session}>
                  <Text variant="secondary" style={styles.strong}>
                    {dayLabel(p.date)}
                  </Text>
                  <Text variant="secondary" tabular>
                    {setsLine(sessionSets)}
                  </Text>
                  <Text variant="caption" color="textSecondary" tabular>
                    {Measures.formatVolume(p.volume)}
                  </Text>
                </View>
              );
            })
          : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[2] },
  next: { gap: 2 },
  nextLabel: { fontFamily: fontFamily.semibold, letterSpacing: 0.8 },
  strong: { fontFamily: fontFamily.semibold },
  session: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3], alignItems: 'baseline', paddingVertical: space[2] },
});
