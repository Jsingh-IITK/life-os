import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useColors, useLayout } from '@/design/theme';
import { fontFamily, space } from '@/design/tokens';

export interface RankedRow {
  label: string;
  value: number;
  /** The figure printed at the end, preformatted (e.g. "₹6,200"). */
  display: string;
  /** Optional target, drawn as a tick on the track (e.g. the budgeted amount). */
  target?: number;
  /** A goal to reach (savings) rather than a limit: reaching it is ✓, not ▲. */
  goal?: boolean;
}

/**
 * Parts of a whole, compared: one bar per part, largest first, on one
 * baseline, one hue. Chosen over a donut because bars on a shared baseline
 * compare more exactly, and the existing colour tokens cannot separate many
 * hues. Going over a target is said in words, not only by colour.
 */
export function RankedBars({
  rows,
  max: limit = 8,
  accessibilityLabel,
}: {
  rows: readonly RankedRow[];
  max?: number;
  accessibilityLabel: string;
}) {
  const colors = useColors();
  const { isMobile } = useLayout();
  // Goals lead; limits follow, largest first.
  const sorted = [...rows].sort((a, b) => Number(!!b.goal) - Number(!!a.goal) || b.value - a.value).slice(0, limit);
  const top = Math.max(...sorted.map((r) => Math.max(r.value, r.target ?? 0)), 1);

  return (
    <View accessible accessibilityLabel={accessibilityLabel} style={styles.list}>
      {sorted.map((r) => {
        const over = !r.goal && r.target !== undefined && r.value > r.target;
        const reached = r.goal && r.target !== undefined && r.value >= r.target;
        return (
          <View key={r.label} style={[styles.row, isMobile ? styles.rowStacked : null]}>
            <Text variant="secondary" numberOfLines={1} style={[styles.label, isMobile ? null : styles.labelFixed]}>
              {r.label}
            </Text>
            <View style={styles.barWrap}>
              <View style={[styles.track, { backgroundColor: colors.surfaceSecondary }]}>
                <View
                  style={[
                    styles.fill,
                    { width: `${(Math.max(0, r.value) / top) * 100}%`, backgroundColor: colors.brandPrimary },
                  ]}
                />
                {r.target !== undefined ? (
                  <View
                    style={[styles.tick, { left: `${(r.target / top) * 100}%`, backgroundColor: colors.textPrimary }]}
                  />
                ) : null}
              </View>
              <Text variant="secondary" tabular style={styles.value}>
                {r.display}
                {over ? ' ▲' : reached ? ' ✓' : ''}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: space[1] },
  label: { fontFamily: fontFamily.medium },
  labelFixed: { width: 150 },
  barWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  track: { flex: 1, height: 12, borderRadius: 999, overflow: 'visible', position: 'relative' },
  fill: { height: 12, borderRadius: 999 },
  tick: { position: 'absolute', top: -3, width: 2, height: 18, borderRadius: 1, marginLeft: -1 },
  value: { minWidth: 84, textAlign: 'right' },
});
