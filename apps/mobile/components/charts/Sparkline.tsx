import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { niceDomain, scale } from '@/components/charts/scale';
import { useColors } from '@/design/theme';

/**
 * A small trend inside a stat tile: 2px line, no axes, the latest point
 * dotted. Decorative next to the number it accompanies, which carries the
 * value; hidden from screen readers for that reason.
 */
export function Sparkline({
  values,
  width = 88,
  height = 32,
}: {
  values: readonly number[];
  width?: number;
  height?: number;
}) {
  const colors = useColors();
  if (values.length < 2) return null;
  const domain = niceDomain(values, { ticks: 2 });
  const padY = 4;
  const x = (i: number) => 3 + (i * (width - 6)) / (values.length - 1);
  const y = (v: number) => padY + (height - 2 * padY) - scale(v, domain, height - 2 * padY);
  const d = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = values.length - 1;

  return (
    // Hidden on the wrapping View: the SVG element itself rejects these props on web.
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
    <Svg width={width} height={height}>
      <Path d={d} stroke={colors.brandPrimary} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={x(last)} cy={y(values[last]!)} r={3} fill={colors.brandPrimary} />
    </Svg>
    </View>
  );
}
