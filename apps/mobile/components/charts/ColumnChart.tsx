import { useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { HitLayer } from '@/components/charts/HitLayer';
import { labelRoom, niceDomain, scale, spreadIndices } from '@/components/charts/scale';
import { useColors } from '@/design/theme';
import { fontFamily } from '@/design/tokens';

export interface Column {
  /** Short x label, e.g. "28 Nov" or "Nov". */
  label: string;
  value: number;
  /** Longer label for the tooltip, e.g. "Week of 23 Nov". Defaults to label. */
  title?: string;
}

/** A column with a 4px rounded top and a square foot on the baseline. */
function columnPath(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}

/**
 * Magnitude per period or session, from a zero baseline. One hue: the
 * highlighted column (usually the latest) in the brand colour, the rest in
 * its lighter step. Columns are at most 24px wide; the leftover is air. An
 * optional band marks a target range, e.g. the prescribed 6–10 reps.
 */
export function ColumnChart({
  columns,
  format,
  highlight,
  band,
  height = 180,
  accessibilityLabel,
}: {
  columns: readonly Column[];
  format: (value: number) => string;
  /** Index drawn in the brand colour and labelled. Defaults to the last column. */
  highlight?: number | null;
  band?: { from: number; to: number; label: string };
  height?: number;
  accessibilityLabel: string;
}) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const pad = { left: 44, right: band ? 44 : 8, top: 18, bottom: 26 };
  const plotW = Math.max(width - pad.left - pad.right, 1);
  const plotH = height - pad.top - pad.bottom;
  const domain = niceDomain([...columns.map((c) => c.value), ...(band ? [band.to] : [])], { fromZero: true });
  const slot = plotW / Math.max(columns.length, 1);
  const barW = Math.min(24, slot * 0.6);
  const cx = (i: number) => pad.left + slot * i + slot / 2;
  const y = (v: number) => pad.top + plotH - scale(v, domain, plotH);
  const hi = highlight === undefined ? columns.length - 1 : highlight;

  const tooltip =
    selected === null ? null : `${columns[selected]!.title ?? columns[selected]!.label} · ${format(columns[selected]!.value)}`;

  return (
    <View onLayout={onLayout} accessible accessibilityLabel={accessibilityLabel} style={{ height }}>
      {width > 0 ? (
        <>
          <Svg width={width} height={height}>
            {band ? (
              <>
                <Rect
                  x={pad.left}
                  y={y(band.to)}
                  width={plotW}
                  height={Math.max(y(band.from) - y(band.to), 1)}
                  fill={colors.surfaceSecondary}
                />
                <SvgText
                  x={pad.left + plotW + 6}
                  y={(y(band.from) + y(band.to)) / 2 + 4}
                  fontSize={11}
                  fontFamily={fontFamily.regular}
                  fill={colors.textSecondary}>
                  {band.label}
                </SvgText>
              </>
            ) : null}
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
            {columns.map((c, i) => {
              const top = y(c.value);
              const isHi = i === hi;
              return (
                <Path
                  key={`c${i}`}
                  d={columnPath(cx(i) - barW / 2, top, barW, pad.top + plotH - top)}
                  fill={isHi || selected === i ? colors.brandPrimary : colors.brandSecondary}
                />
              );
            })}
            {hi !== null && hi >= 0 && columns[hi] && columns[hi]!.value > 0 ? (
              <SvgText
                x={cx(hi)}
                y={y(columns[hi]!.value) - 6}
                fontSize={11}
                fontFamily={fontFamily.semibold}
                fill={colors.textPrimary}
                textAnchor="middle">
                {format(columns[hi]!.value)}
              </SvgText>
            ) : null}
            {spreadIndices(columns.length, Math.max(2, Math.min(8, Math.floor(plotW / labelRoom(columns)) + 1))).map((i) => (
              <SvgText
                key={`x${i}`}
                x={cx(i)}
                y={height - 6}
                fontSize={11}
                fontFamily={fontFamily.regular}
                fill={colors.textSecondary}
                textAnchor="middle">
                {columns[i]!.label}
              </SvgText>
            ))}
          </Svg>
          <HitLayer
            xs={columns.map((_, i) => cx(i))}
            width={width}
            height={height}
            selected={selected}
            onSelect={setSelected}
            tooltip={tooltip}
            labelFor={(i) => `${columns[i]!.title ?? columns[i]!.label}: ${format(columns[i]!.value)}`}
          />
        </>
      ) : null}
    </View>
  );
}
