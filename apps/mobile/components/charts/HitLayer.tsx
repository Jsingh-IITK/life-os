import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useColors } from '@/design/theme';
import { radius, space } from '@/design/tokens';

/**
 * Hover (web) and tap (Android) for any chart: one invisible strip per data
 * point, wider than the mark, so a finger finds it. The selected point's
 * tooltip floats above the plot, clamped inside it.
 */
export function HitLayer({
  xs,
  width,
  height,
  top = 0,
  selected,
  onSelect,
  tooltip,
  labelFor,
}: {
  /** Centre x of each point, in plot pixels. */
  xs: readonly number[];
  width: number;
  height: number;
  top?: number;
  selected: number | null;
  onSelect: (index: number | null) => void;
  tooltip: string | null;
  /** Screen-reader label for each strip. */
  labelFor: (index: number) => string;
}) {
  const colors = useColors();
  const half = (i: number) => {
    const left = i === 0 ? 0 : (xs[i]! + xs[i - 1]!) / 2;
    const right = i === xs.length - 1 ? width : (xs[i]! + xs[i + 1]!) / 2;
    return { left, width: Math.max(right - left, 24) };
  };

  const tipWidth = 180;
  const tipLeft =
    selected === null ? 0 : Math.max(0, Math.min(width - tipWidth, (xs[selected] ?? 0) - tipWidth / 2));

  return (
    <View style={[StyleSheet.absoluteFill, { top }]} pointerEvents="box-none">
      {xs.map((_, i) => {
        const strip = half(i);
        return (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={labelFor(i)}
            onHoverIn={() => onSelect(i)}
            onHoverOut={() => onSelect(null)}
            onPress={() => onSelect(selected === i ? null : i)}
            style={{ position: 'absolute', left: strip.left, width: strip.width, top: 0, height }}
          />
        );
      })}
      {selected !== null && tooltip ? (
        <View
          pointerEvents="none"
          style={[
            styles.tip,
            {
              left: tipLeft,
              width: tipWidth,
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.borderPrimary,
            },
          ]}>
          <Text variant="caption" tabular style={styles.tipText}>
            {tooltip}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tip: {
    position: 'absolute',
    top: -space[2],
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space[1],
    paddingHorizontal: space[2],
    alignItems: 'center',
  },
  tipText: { textAlign: 'center' },
});
