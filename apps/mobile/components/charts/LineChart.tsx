import { useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { HitLayer } from '@/components/charts/HitLayer';
import { labelRoom, niceDomain, scale, spreadIndices } from '@/components/charts/scale';
import { useColors } from '@/design/theme';
import { fontFamily } from '@/design/tokens';

export interface LinePoint {
  /** Short x label, e.g. "28 Nov". */
  label: string;
  value: number;
  /** Optional context series (dashed grey), same x. */
  compare?: number;
}

/**
 * A trend over time: one series in the brand colour, an optional context
 * series dashed in grey (emphasis, not a second hue), both on one axis in
 * the same unit. 2px lines, 8px markers ringed in the surface colour, three
 * recessive gridlines, the last point labelled directly.
 */
export function LineChart({
  points,
  format,
  seriesLabel,
  compareLabel,
  height = 200,
  accessibilityLabel,
}: {
  points: readonly LinePoint[];
  format: (value: number) => string;
  seriesLabel: string;
  compareLabel?: string;
  height?: number;
  accessibilityLabel: string;
}) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const pad = { left: 52, right: Math.max(72, Math.round(Math.max(seriesLabel.length, compareLabel?.length ?? 0) * 6.5) + 24), top: 18, bottom: 26 };
  const plotW = Math.max(width - pad.left - pad.right, 1);
  const plotH = height - pad.top - pad.bottom;

  const values = points.flatMap((p) => (p.compare !== undefined ? [p.value, p.compare] : [p.value]));
  const domain = niceDomain(values);
  const x = (i: number) => pad.left + (points.length === 1 ? plotW / 2 : (i * plotW) / (points.length - 1));
  const y = (v: number) => pad.top + plotH - scale(v, domain, plotH);
  const path = (get: (p: LinePoint) => number | undefined) =>
    points
      .map((p, i) => {
        const v = get(p);
        return v === undefined ? null : `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');

  const last = points.length - 1;
  const lastPoint = points[last];
  const hasCompare = points.some((p) => p.compare !== undefined);
  // Keep the two end labels from overlapping.
  let labelY = lastPoint ? y(lastPoint.value) : 0;
  let compareY = lastPoint?.compare !== undefined ? y(lastPoint.compare) : 0;
  if (hasCompare && Math.abs(labelY - compareY) < 14) {
    if (labelY >= compareY) labelY = compareY + 14;
    else compareY = labelY + 14;
  }

  const tooltip =
    selected === null
      ? null
      : `${points[selected]!.label} · ${format(points[selected]!.value)}` +
        (points[selected]!.compare !== undefined && compareLabel
          ? ` · ${compareLabel.toLowerCase()} ${format(points[selected]!.compare!)}`
          : '');

  return (
    <View onLayout={onLayout} accessible accessibilityLabel={accessibilityLabel} style={{ height }}>
      {width > 0 ? (
        <>
          <Svg width={width} height={height}>
            {domain.ticks.map((t) => (
              <Line
                key={`g${t}`}
                x1={pad.left}
                x2={pad.left + plotW}
                y1={y(t)}
                y2={y(t)}
                stroke={colors.borderPrimary}
                strokeWidth={1}
              />
            ))}
            {domain.ticks.map((t) => (
              <SvgText
                key={`t${t}`}
                x={pad.left - 8}
                y={y(t) + 4}
                fontSize={11}
                fontFamily={fontFamily.regular}
                fill={colors.textSecondary}
                textAnchor="end">
                {format(t)}
              </SvgText>
            ))}
            {spreadIndices(points.length, Math.max(2, Math.min(6, Math.floor(plotW / labelRoom(points)) + 1))).map((i) => (
              <SvgText
                key={`x${i}`}
                x={x(i)}
                y={height - 6}
                fontSize={11}
                fontFamily={fontFamily.regular}
                fill={colors.textSecondary}
                textAnchor={points.length === 1 ? 'middle' : i === 0 ? 'start' : i === last ? 'end' : 'middle'}>
                {points[i]!.label}
              </SvgText>
            ))}

            {selected !== null ? (
              <Line
                x1={x(selected)}
                x2={x(selected)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke={colors.textSecondary}
                strokeWidth={1}
                strokeDasharray="2 3"
              />
            ) : null}

            {hasCompare ? (
              <Path
                d={path((p) => p.compare)}
                // brandSecondary: validated against brandPrimary in light mode
                // (ΔE 19). In dark mode no existing token both separates and
                // shows on the surface, so screens avoid a second series and
                // the dash plus direct label carry it where one is used.
                stroke={colors.brandSecondary}
                strokeWidth={2}
                strokeDasharray="5 4"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            <Path
              d={path((p) => p.value)}
              stroke={colors.brandPrimary}
              strokeWidth={2}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {points.map((p, i) => (
              <Circle
                key={`p${i}`}
                cx={x(i)}
                cy={y(p.value)}
                r={selected === i || i === last ? 5 : 4}
                fill={colors.brandPrimary}
                stroke={colors.surfacePrimary}
                strokeWidth={2}
              />
            ))}

            {lastPoint ? (
              <SvgText
                x={x(last) + 10}
                y={labelY + 4}
                fontSize={12}
                fontFamily={fontFamily.semibold}
                fill={colors.textPrimary}>
                {seriesLabel}
              </SvgText>
            ) : null}
            {hasCompare && compareLabel && lastPoint?.compare !== undefined ? (
              <SvgText
                x={x(last) + 10}
                y={compareY + 4}
                fontSize={12}
                fontFamily={fontFamily.regular}
                fill={colors.textSecondary}>
                {compareLabel}
              </SvgText>
            ) : null}
          </Svg>
          <HitLayer
            xs={points.map((_, i) => x(i))}
            width={width}
            height={height}
            selected={selected}
            onSelect={setSelected}
            tooltip={tooltip}
            labelFor={(i) => `${points[i]!.label}: ${format(points[i]!.value)}`}
          />
        </>
      ) : null}
    </View>
  );
}

