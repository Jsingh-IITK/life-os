import AsyncStorage from '@react-native-async-storage/async-storage';
import { Money } from '@life-os/finance-core';
import { Consistency, Progress } from '@life-os/fitness-core';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Grid, SectionHead, Text } from '@/components/ui';
import { space } from '@/design/tokens';
import { kg, shortDay, volumeLabel } from '@/lib/fitness-format';
import { localDateISO, useBodyweight, useFitnessWeek, useTrainingOverview } from '@/lib/queries/fitness';
import { useWeekSpend } from '@/lib/queries/summary';

const KEY = (weekStart: string) => `recap-dismissed-${weekStart}`;

/**
 * Last week at a glance, shown at the start of a week (Monday to Wednesday)
 * until dismissed. Every figure comes from the engines; this only compares
 * last week with the one before and says which way it went, in words.
 */
export function WeekRecap() {
  const today = localDateISO();
  const thisWeek = Consistency.weekStart(today);
  const lastWeek = Consistency.addDays(thisWeek, -7);
  const weekday = Consistency.isoWeekdayOf(today);

  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => {
    void AsyncStorage.getItem(KEY(thisWeek))
      .then((v) => setDismissed(v === '1'))
      .catch(() => setDismissed(false));
  }, [thisWeek]);

  const spend = useWeekSpend(lastWeek);
  const week = useFitnessWeek(lastWeek);
  const overview = useTrainingOverview(3);
  const weight = useBodyweight(3);

  if (weekday > 3 || dismissed !== false) return null;

  const s = week.data?.summary;
  const vols = overview.data?.weeklyVolume ?? [];
  const volLast = vols.find((v) => v.weekStart === lastWeek)?.volume ?? null;
  const volBefore = vols.find((v) => v.weekStart === Consistency.addDays(lastWeek, -7))?.volume ?? null;
  const weights = Progress.weeklyBodyweight(weight.data ?? [], today, 3);
  const wLast = weights.find((w) => w.weekStart === lastWeek)?.weight ?? null;
  const wBefore = weights.find((w) => w.weekStart === Consistency.addDays(lastWeek, -7))?.weight ?? null;

  const stats: { label: string; value: string; change?: string }[] = [];
  if (spend.data) {
    const diff = Money.subtract(spend.data.thisWeek, spend.data.weekBefore);
    stats.push({
      label: 'Spent',
      value: Money.formatINR(spend.data.thisWeek),
      change: Money.isZero(diff)
        ? 'same as the week before'
        : `${Money.isPositive(diff) ? '▲' : '▼'} ${Money.formatCompactINR(Money.abs(diff))} vs week before`,
    });
  }
  if (s && s.planned > 0) {
    stats.push({
      label: 'Workouts',
      value: `${s.done} / ${s.planned}`,
      change: s.missed > 0 ? `${s.missed} missed` : s.done >= s.planned ? '✓ every session' : undefined,
    });
  }
  if (volLast !== null && volLast > 0) {
    stats.push({
      label: 'Volume',
      value: volumeLabel(volLast),
      change:
        volBefore === null || volBefore === 0
          ? undefined
          : volLast === volBefore
            ? 'same as the week before'
            : `${volLast > volBefore ? '▲' : '▼'} ${volumeLabel(Math.abs(volLast - volBefore))}`,
    });
  }
  if (wLast !== null) {
    stats.push({
      label: 'Bodyweight',
      value: kg(wLast),
      change: wBefore === null ? undefined : wLast === wBefore ? 'no change' : `${wLast > wBefore ? '▲' : '▼'} ${kg(Math.abs(wLast - wBefore))}`,
    });
  }
  if (stats.length === 0) return null;

  return (
    <Card style={styles.card} accessibilityLabel={`Last week recap, week of ${shortDay(lastWeek)}`}>
      <SectionHead
        title={`Last week · ${shortDay(lastWeek)}`}
        trailing={
          <Button
            label="Dismiss"
            variant="ghost"
            size="small"
            onPress={() => {
              setDismissed(true);
              void AsyncStorage.setItem(KEY(thisWeek), '1').catch(() => {});
            }}
          />
        }
      />
      <Grid columns={4}>
        {stats.map((st) => (
          <View key={st.label} style={styles.stat}>
            <Text variant="caption" color="textSecondary">
              {st.label}
            </Text>
            <Text variant="sectionHeading" tabular>
              {st.value}
            </Text>
            {st.change ? (
              <Text variant="caption" color="textSecondary">
                {st.change}
              </Text>
            ) : null}
          </View>
        ))}
      </Grid>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space[3] },
  stat: { gap: 2 },
});
