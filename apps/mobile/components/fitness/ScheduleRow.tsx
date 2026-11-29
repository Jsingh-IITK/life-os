import type { Consistency } from '@life-os/fitness-core';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useColors } from '@/design/theme';
import { fontFamily, space } from '@/design/tokens';

/**
 * One day of the planned week (docs/design/DIRECTION_B.md, Step 2).
 * Done: filled. Today: 2px brand border. Upcoming: 1px border. Rest: dashed.
 * Every state is a symbol and a word, never colour alone.
 */

const LABEL: Record<Consistency.DayStatus, string> = {
  done: '✓ Done',
  partial: '◐ Partial',
  in_progress: '● In progress',
  skipped: '– Skipped',
  missed: '✕ Missed',
  upcoming: '○ Upcoming',
  rest: 'Rest day',
  optional: '○ Optional',
  unplanned: 'Before your plan',
};

export function ScheduleRow({
  day,
  title,
  detail,
  status,
  isToday,
  trailing,
}: {
  day: string;
  title: string;
  detail?: string;
  status: Consistency.DayStatus;
  isToday: boolean;
  trailing?: React.ReactNode;
}) {
  const colors = useColors();
  const filled = status === 'done';
  const muted = status === 'unplanned';

  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: filled ? colors.surfaceSecondary : 'transparent',
          borderColor: isToday ? colors.brandPrimary : colors.borderPrimary,
          borderWidth: isToday ? 2 : filled ? 0 : 1,
          borderStyle: status === 'rest' ? 'dashed' : 'solid',
          opacity: muted ? 0.6 : 1,
        },
      ]}>
      <Text variant="caption" color="textSecondary" style={styles.day}>
        {day}
      </Text>
      <View style={styles.text}>
        <Text variant="secondary" style={styles.title}>
          {title}
        </Text>
        {detail ? (
          <Text variant="caption" color="textSecondary">
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing}
      <View
        style={[
          styles.pill,
          {
            backgroundColor: isToday ? colors.brandPrimary : status === 'done' ? colors.brandSubtle : colors.surfaceSecondary,
          },
        ]}>
        <Text variant="caption" color={isToday ? 'onBrand' : status === 'done' ? 'textPrimary' : 'textSecondary'}>
          {isToday && status === 'upcoming' ? '● Today' : LABEL[status]}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    borderRadius: 12,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    minHeight: 52,
  },
  day: { width: 34, fontFamily: fontFamily.semibold, letterSpacing: 0.6, textTransform: 'uppercase' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontFamily: fontFamily.semibold },
  pill: { borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10 },
});
