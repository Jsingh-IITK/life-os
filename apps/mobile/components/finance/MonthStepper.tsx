import { StyleSheet, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { space } from '@/design/tokens';
import { monthLabel } from '@/lib/queries/budgets';
import { shiftMonth } from '@/lib/queries/summary';

/**
 * ‹ November 2026 › — steps the month a screen shows. Never moves past the
 * current month: there is nothing recorded in the future to look at.
 */
export function MonthStepper({
  month,
  current,
  onChange,
}: {
  month: string;
  current: string;
  onChange: (month: string) => void;
}) {
  const atCurrent = month >= current;
  const label = monthLabel(month);
  return (
    <View style={styles.row} accessibilityRole="toolbar">
      <Button
        label="‹"
        variant="secondary"
        accessibilityLabel={`Previous month, ${monthLabel(shiftMonth(month, -1))}`}
        onPress={() => onChange(shiftMonth(month, -1))}
        style={styles.arrow}
      />
      <Text variant="cardHeading" style={styles.label} accessibilityLiveRegion="polite">
        {label}
      </Text>
      <Button
        label="›"
        variant="secondary"
        disabled={atCurrent}
        accessibilityLabel={atCurrent ? 'Next month, not available' : `Next month, ${monthLabel(shiftMonth(month, 1))}`}
        onPress={() => onChange(shiftMonth(month, 1))}
        style={styles.arrow}
      />
      {atCurrent ? null : (
        <Button label="Back to this month" variant="ghost" size="small" onPress={() => onChange(current)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' },
  arrow: { minWidth: 44, minHeight: 44 },
  label: { minWidth: 150, textAlign: 'center' },
});
