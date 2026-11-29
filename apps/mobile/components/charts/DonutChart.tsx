import { Money } from '@life-os/finance-core';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Text } from '@/components/ui/Text';
import { useColors, useLayout } from '@/design/theme';
import { fontFamily, space } from '@/design/tokens';

export interface Slice {
  label: string;
  value: Money.Paise;
  /** Optional plan for this slice; going over is marked ▲ in the legend. */
  target?: Money.Paise;
}

/**
 * Shades of the brand hue, darkest for the largest slice. The colour tokens
 * cannot separate several distinct hues (see the palette check in the
 * chart kit), so slices are told apart by order and the legend beside them,
 * which names every slice with its amount and share: never colour alone.
 */
const SHADES = [1, 0.74, 0.54, 0.38, 0.25, 0.15];

function arc(cx: number, cy: number, r: number, inner: number, from: number, to: number) {
  const pt = (rad: number, a: number) => `${cx + rad * Math.cos(a)} ${cy + rad * Math.sin(a)}`;
  const large = to - from > Math.PI ? 1 : 0;
  return [
    `M ${pt(r, from)}`,
    `A ${r} ${r} 0 ${large} 1 ${pt(r, to)}`,
    `L ${pt(inner, to)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${pt(inner, from)}`,
    'Z',
  ].join(' ');
}

/**
 * Parts of a month's spending: a donut with the total in the middle and a
 * legend of every slice. Beyond `max - 1` slices the rest fold into "Other".
 * Hover or tap a slice or legend row to bring it forward.
 */
export function DonutChart({
  slices,
  max = 6,
  size = 168,
  centreLabel = 'spent',
  accessibilityLabel,
}: {
  slices: readonly Slice[];
  max?: number;
  size?: number;
  centreLabel?: string;
  accessibilityLabel: string;
}) {
  const colors = useColors();
  const { isMobile } = useLayout();
  const [active, setActive] = useState<number | null>(null);

  const sorted = [...slices].filter((s) => Money.isPositive(s.value)).sort((a, b) => Money.compare(b.value, a.value));
  const shown: Slice[] =
    sorted.length > max
      ? [...sorted.slice(0, max - 1), { label: 'Other', value: Money.sum(sorted.slice(max - 1).map((s) => s.value)) }]
      : sorted;
  const total = Money.sum(shown.map((s) => s.value));
  const pcts = Money.percentShares(shown.map((s) => s.value));

  const c = size / 2;
  const r = c - 2;
  const inner = r * 0.64;
  let angle = -Math.PI / 2;
  const paths = shown.map((s) => {
    const sweep = (s.value / total) * Math.PI * 2;
    const from = angle;
    angle += sweep;
    return { from, to: angle };
  });

  const focus = active === null ? null : shown[active];

  return (
    <View accessible accessibilityLabel={accessibilityLabel} style={[styles.wrap, isMobile ? styles.wrapStacked : null]}>
      <View style={[{ width: size, height: size }, isMobile ? styles.centred : null]}>
        <Svg width={size} height={size}>
          {shown.length === 1 ? (
            <Circle cx={c} cy={c} r={(r + inner) / 2} stroke={colors.brandPrimary} strokeWidth={r - inner} fill="none" />
          ) : (
            paths.map((p, i) => (
              <Path
                key={shown[i]!.label}
                d={arc(c, c, active === i ? r + 2 : r, inner, p.from, p.to)}
                fill={colors.brandPrimary}
                fillOpacity={SHADES[i] ?? 0.15}
                // The 2px surface gap between slices.
                stroke={colors.surfacePrimary}
                strokeWidth={2}
                opacity={active === null || active === i ? 1 : 0.45}
                onPress={() => setActive(active === i ? null : i)}
              />
            ))
          )}
        </Svg>
        <View style={styles.centre} pointerEvents="none">
          <Text variant="sectionHeading" tabular>
            {Money.formatCompactINR(focus ? focus.value : total)}
          </Text>
          <Text variant="caption" color="textSecondary" numberOfLines={1} style={styles.centreLabel}>
            {focus ? focus.label : centreLabel}
          </Text>
        </View>
      </View>

      <View style={styles.legend}>
        {shown.map((s, i) => (
          <Pressable
            key={s.label}
            onHoverIn={() => setActive(i)}
            onHoverOut={() => setActive(null)}
            onPress={() => setActive(active === i ? null : i)}
            accessibilityLabel={`${s.label}, ${Money.formatINR(s.value)}, ${pcts[i]}%`}
            style={[styles.row, { opacity: active === null || active === i ? 1 : 0.5 }]}>
            <View style={[styles.swatch, { backgroundColor: colors.brandPrimary, opacity: SHADES[i] ?? 0.15 }]} />
            <Text variant="secondary" numberOfLines={1} style={styles.name}>
              {s.label}
            </Text>
            <Text variant="secondary" tabular style={styles.amount}>
              {Money.formatINR(s.value)}
              {s.target !== undefined && Money.compare(s.value, s.target) > 0 ? ' ▲' : ''}
            </Text>
            <Text variant="caption" color="textSecondary" tabular style={styles.pct}>
              {pcts[i]}%
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: space[5] },
  wrapStacked: { flexDirection: 'column', alignItems: 'stretch' },
  centred: { alignSelf: 'center' },
  centre: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[5] },
  centreLabel: { maxWidth: '100%' },
  legend: { flex: 1, gap: space[2], minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingVertical: 2 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  name: { flex: 1, fontFamily: fontFamily.medium },
  amount: { textAlign: 'right' },
  pct: { width: 36, textAlign: 'right' },
});
