import type { Consistency } from '@life-os/fitness-core';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useColors } from '@/design/theme';
import { fontFamily, space } from '@/design/tokens';

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/** The symbol in each circle, and the word a screen reader hears. */
const MARK: Record<Consistency.DayStatus, { symbol: string | null; word: string }> = {
  done: { symbol: '✓', word: 'done' },
  partial: { symbol: '◐', word: 'partly done' },
  in_progress: { symbol: '●', word: 'in progress' },
  skipped: { symbol: '–', word: 'skipped' },
  missed: { symbol: '✕', word: 'missed' },
  upcoming: { symbol: null, word: 'planned' },
  rest: { symbol: null, word: 'rest' },
  optional: { symbol: null, word: 'optional' },
  unplanned: { symbol: null, word: 'before your plan' },
};

/**
 * The week at a glance (docs/design/DIRECTION_B.md, Step 2): a day label
 * over a 36px circle. Done is filled with a check; today has a 2px ring;
 * planned days show the date; rest days are dashed. Missed and skipped carry
 * a symbol, so no state relies on colour alone.
 */
export function WeekStrip({ days, today }: { days: readonly Consistency.DayResult[]; today: string }) {
  const colors = useColors();

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={days
        .map((d, i) => `${DAYS[i]!.slice(0, 3)} ${d.date === today ? 'today ' : ''}${MARK[d.status].word}`)
        .join(', ')}>
      {days.map((d, i) => {
        const isToday = d.date === today;
        const done = d.status === 'done';
        const mark = MARK[d.status];
        return (
          <View key={d.date} style={styles.day}>
            <Text variant="caption" color={isToday ? 'textPrimary' : 'textSecondary'} style={styles.label}>
              {DAYS[i]}
            </Text>
            <View
              style={[
                styles.circle,
                {
                  backgroundColor: done ? colors.brandPrimary : 'transparent',
                  borderColor: isToday ? colors.brandPrimary : colors.borderPrimary,
                  borderWidth: done ? 0 : isToday ? 2 : 1,
                  borderStyle: d.status === 'rest' ? 'dashed' : 'solid',
                  opacity: d.status === 'unplanned' ? 0.5 : 1,
                },
              ]}>
              <Text
                variant="caption"
                color={done ? 'onBrand' : isToday ? 'textPrimary' : 'textSecondary'}
                style={styles.inner}>
                {mark.symbol ?? (d.status === 'rest' ? 'Rest' : String(Number(d.date.slice(8, 10))))}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space[1] },
  day: { alignItems: 'center', gap: space[1], flex: 1 },
  label: { fontSize: 11, fontFamily: fontFamily.semibold, letterSpacing: 0.6 },
  circle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  inner: { fontFamily: fontFamily.semibold, fontSize: 11 },
});
