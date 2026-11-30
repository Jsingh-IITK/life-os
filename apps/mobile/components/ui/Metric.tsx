import { Platform, StyleSheet, View } from 'react-native';

import { Sparkline } from '@/components/charts/Sparkline';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useColors } from '@/design/theme';
import { space } from '@/design/tokens';

export interface MetricProps {
  label: string;
  /** Preformatted — formatting belongs to the core packages, not the UI. */
  value: string;
  /** Change, preformatted with its symbol, e.g. "▲ +2.5kg". */
  delta?: string;
  /** Direction of the change; drawn as a pill so it never relies on colour alone. */
  deltaTone?: 'up' | 'down' | 'flat';
  /**
   * Marks a derived figure. The PRD requires estimates be distinguishable from
   * actuals, so this renders as visible text rather than only a style change.
   */
  estimate?: boolean;
  /** One short line under the value. */
  footnote?: string;
  /** Values over time, oldest first, drawn as a sparkline beside the value. */
  trend?: readonly number[];
}

/**
 * The stat tile (Direction B "Metric"): a label, one big figure, an optional
 * change pill and sparkline. Says one thing at a glance.
 */
export function Metric({ label, value, delta, deltaTone = 'flat', estimate, footnote, trend }: MetricProps) {
  const colors = useColors();
  const pillBg = deltaTone === 'up' ? colors.brandSubtle : colors.surfaceSecondary;

  return (
    <Card variant="metric" style={styles.card}>
      <View style={styles.labelRow}>
        <Text variant="caption" color="textSecondary">
          {label}
        </Text>
        {estimate ? (
          <Text variant="caption" color="textSecondary">
            estimate
          </Text>
        ) : null}
      </View>

      <View style={styles.valueRow}>
        {/* The figure wins: never truncated, never split across lines. On a
            phone it shrinks to fit one line (₹1,30,000 broke as "₹1,30,0 / 00");
            the web has no fit-to-width, and its columns are wide enough. */}
        <Text
          variant="metric"
          tabular
          style={[styles.value, NATIVE ? styles.valueNative : null]}
          {...(NATIVE ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.55 } : null)}>
          {value}
        </Text>
        {trend && trend.length >= 2 ? <Sparkline values={trend} /> : null}
      </View>

      {delta ? (
        <View style={[styles.pill, { backgroundColor: pillBg }]}>
          <Text variant="caption" color={deltaTone === 'up' ? 'textPrimary' : 'textSecondary'} tabular>
            {delta}
          </Text>
        </View>
      ) : null}

      {footnote ? (
        <Text variant="caption" color="textSecondary" numberOfLines={2}>
          {footnote}
        </Text>
      ) : null}
    </Card>
  );
}

const NATIVE = Platform.OS !== 'web';

const styles = StyleSheet.create({
  // Fills its grid cell, so tiles in one row share a height.
  card: { gap: space[1], minWidth: 0, flexGrow: 1 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space[2] },
  valueRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  value: { flexShrink: 0 },
  valueNative: { flexShrink: 1, maxWidth: '100%' },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingVertical: 2, paddingHorizontal: space[2] },
});
