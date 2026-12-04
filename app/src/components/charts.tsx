import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Rect, Text as SvgText } from 'react-native-svg';
import { FONT, colors } from '@/lib/theme';

/** Circular progress (0..1) with arbitrary content in the middle. Defaults are tuned for a dark card. */
export function Ring({
  progress,
  size = 160,
  stroke = 14,
  track = 'rgba(255,255,255,0.14)',
  color = colors.accent,
  doneColor = colors.success,
  children,
}: {
  progress: number;
  size?: number;
  stroke?: number;
  track?: string;
  color?: string;
  doneColor?: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={p >= 1 ? doneColor : color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`}
          rotation={-90}
          originX={size / 2}
          originY={size / 2}
        />
      </Svg>
      {children}
    </View>
  );
}

/** Minimal bar chart; the last bar (today) is the Workiz yellow. Labels are always left-to-right. */
export function Bars({ data, width, height = 130 }: { data: { label: string; value: number }[]; width: number; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const labelH = 22;
  const chartH = height - labelH;
  const slot = width / data.length;
  const barW = Math.min(30, slot * 0.58);
  return (
    <Svg width={width} height={height}>
      {data.map((d, i) => {
        const h = d.value > 0 ? Math.max(6, (d.value / max) * (chartH - 6)) : 4;
        const x = i * slot + (slot - barW) / 2;
        const isToday = i === data.length - 1;
        return (
          <React.Fragment key={d.label + i}>
            <Rect x={x} y={chartH - h} width={barW} height={h} rx={7} fill={isToday ? colors.accent : d.value > 0 ? colors.ink : colors.line} />
            <SvgText
              x={i * slot + slot / 2}
              y={height - 5}
              fontSize={11}
              fontFamily={FONT}
              fontWeight={isToday ? '700' : '500'}
              fill={isToday ? colors.ink : colors.muted}
              textAnchor="middle"
            >
              {d.label}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

/** Two-segment horizontal split bar (card = navy, check = yellow). */
export function SplitBar({ a, b, colorA = colors.ink, colorB = colors.accent }: { a: number; b: number; colorA?: string; colorB?: string }) {
  const total = a + b;
  return (
    <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.line }}>
      {total > 0 && (
        <>
          <View style={{ flex: a, backgroundColor: colorA }} />
          <View style={{ flex: b, backgroundColor: colorB }} />
        </>
      )}
    </View>
  );
}
