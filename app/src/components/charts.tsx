import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Rect, Text as SvgText } from 'react-native-svg';
import { colors } from '@/lib/theme';

/** Circular progress (0..1) with arbitrary content in the middle. */
export function Ring({ progress, size = 150, stroke = 14, children }: { progress: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.primarySoft} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={p >= 1 ? colors.success : colors.primary}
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

/** Minimal bar chart; the last bar (today) is highlighted. */
export function Bars({ data, width, height = 120 }: { data: { label: string; value: number }[]; width: number; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const labelH = 20;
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
            <Rect x={x} y={chartH - h} width={barW} height={h} rx={6} fill={isToday ? colors.primary : d.value > 0 ? '#BFD2FF' : colors.line} />
            <SvgText x={i * slot + slot / 2} y={height - 4} fontSize={11} fontWeight={isToday ? '700' : '500'} fill={isToday ? colors.ink : colors.muted} textAnchor="middle">
              {d.label}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

/** Two-segment horizontal split bar (e.g. card vs check). */
export function SplitBar({ a, b, colorA = colors.primary, colorB = '#7C5CFF' }: { a: number; b: number; colorA?: string; colorB?: string }) {
  const total = a + b;
  return (
    <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.line }}>
      {total > 0 && (
        <>
          <View style={{ flex: a, backgroundColor: colorA }} />
          <View style={{ flex: b, backgroundColor: colorB }} />
        </>
      )}
    </View>
  );
}
