import { Children } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { useLayout } from '@/design/theme';
import { space } from '@/design/tokens';

export interface GridProps extends ViewProps {
  /** Columns at desktop width. Steps down automatically below it. */
  columns: 2 | 3 | 4 | 5;
}

/**
 * React Native has no CSS Grid, so the mockup's grid-4 / grid-3 / grid-2 are
 * reproduced with flex wrapping and an explicit basis.
 *
 * Breakpoints mirror the mockup's media queries: four columns become two under
 * 1100px, and two- and three-column grids collapse to one under 760px while
 * four-column stays two-up — which is what keeps the metric row readable on a
 * phone instead of becoming a tall stack.
 */
export function Grid({ columns, style, children, ...rest }: GridProps) {
  const { width } = useLayout();

  // Metric rows (4 or 5 tiles) stay two-up on smaller screens.
  const metricRow = columns >= 4;
  let effective: 1 | 2 | 3 | 4 | 5 = columns;
  if (width < 1100 && metricRow) effective = 2;
  if (width < 760) effective = metricRow ? 2 : 1;

  const basis = `${100 / effective}%`;

  return (
    <View style={[styles.grid, style]} {...rest}>
      {/* The negative-margin trick keeps gutters even without gap support
          differences between platforms biting. */}
      {/* Flattened: children built from several lists (a .map() beside
          placeholders) must each get a cell, not share one. */}
      {/* An odd tile left over in a two-up metric row takes the full width,
          rather than sitting half-empty. */}
      {Children.toArray(children).map((child, i, all) => {
        const lone = metricRow && effective === 2 && all.length % 2 === 1 && i === all.length - 1;
        const cellBasis = lone ? '100%' : basis;
        return (
          <View key={i} style={[styles.cell, { flexBasis: cellBasis, maxWidth: cellBasis }]}>
            {child}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space[2] },
  cell: { paddingHorizontal: space[2], paddingBottom: space[4], minWidth: 0 },
});
