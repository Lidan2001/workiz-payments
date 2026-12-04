import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, shadow } from '@/lib/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// ---- Typography ------------------------------------------------------------
const textVariants = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  h2: { fontSize: 18, fontWeight: '700', color: colors.ink },
  body: { fontSize: 15, color: colors.ink },
  muted: { fontSize: 13, color: colors.muted },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.6, textTransform: 'uppercase' },
  big: { fontSize: 38, fontWeight: '800', color: colors.ink, letterSpacing: -1 },
});

export function T({ v = 'body', style, children, ...rest }: { v?: keyof typeof textVariants; style?: StyleProp<TextStyle>; children: React.ReactNode } & React.ComponentProps<typeof Text>) {
  return (
    <Text {...rest} style={[textVariants[v], style]}>
      {children}
    </Text>
  );
}

// ---- Layout ----------------------------------------------------------------
export function Screen({
  children,
  scroll = true,
  onRefresh,
  refreshing = false,
  edges = ['top'],
  contentStyle,
  keyboard,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  edges?: ('top' | 'bottom')[];
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
}) {
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: colors.bg }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[{ padding: 20, paddingBottom: 40, gap: 16 }, contentStyle]}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} /> : undefined}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={keyboard}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const base = [styles.card, style];
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [...base, pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}

// ---- Buttons ---------------------------------------------------------------
export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = {
    primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
    secondary: { bg: colors.primarySoft, fg: colors.primaryDark, border: colors.primarySoft },
    ghost: { bg: 'transparent', fg: colors.primary, border: colors.line },
    danger: { bg: colors.danger, fg: colors.white, border: colors.danger },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={20} color={palette.fg} />}
          <Text style={{ color: palette.fg, fontSize: 16, fontWeight: '700' }}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && { backgroundColor: colors.primary, borderColor: colors.primary }]}
    >
      {icon && <Ionicons name={icon} size={14} color={selected ? colors.white : colors.muted} />}
      <Text style={{ color: selected ? colors.white : colors.ink, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

// ---- Inputs ----------------------------------------------------------------
export type TextInputRef = React.ComponentRef<typeof TextInput>;

export const TextField = React.forwardRef<
  TextInputRef,
  { label: string; error?: string; hint?: string; right?: React.ReactNode; style?: StyleProp<ViewStyle> } & TextInputProps
>(function TextField({ label, error, hint, right, style, ...input }, ref) {
  return (
    <View style={[{ gap: 6 }, style]}>
      <T v="label">{label}</T>
      <View style={[styles.inputWrap, !!error && { borderColor: colors.danger }]}>
        <TextInput
          ref={ref}
          placeholderTextColor="#A5AEC2"
          autoCorrect={false}
          {...input}
          style={{ flex: 1, fontSize: 16, color: colors.ink, paddingVertical: 14 }}
        />
        {right}
      </View>
      {error ? <T v="muted" style={{ color: colors.danger }}>{error}</T> : hint ? <T v="muted">{hint}</T> : null}
    </View>
  );
});

// ---- Feedback ----------------------------------------------------------------
export function Banner({ kind = 'error', text, action }: { kind?: 'error' | 'info' | 'warn'; text: string; action?: { label: string; onPress: () => void } }) {
  const p = {
    error: { bg: colors.dangerSoft, fg: colors.danger, icon: 'alert-circle' as const },
    info: { bg: colors.primarySoft, fg: colors.primaryDark, icon: 'information-circle' as const },
    warn: { bg: colors.warnSoft, fg: '#9A6200', icon: 'warning' as const },
  }[kind];
  return (
    <View style={[styles.banner, { backgroundColor: p.bg }]}>
      <Ionicons name={p.icon} size={20} color={p.fg} />
      <Text style={{ flex: 1, color: p.fg, fontSize: 14, fontWeight: '500' }}>{text}</Text>
      {action && (
        <Pressable onPress={action.onPress} hitSlop={8}>
          <Text style={{ color: p.fg, fontWeight: '800' }}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ padding: 40, alignItems: 'center', gap: 12 }}>
      <ActivityIndicator color={colors.primary} />
      {label && <T v="muted">{label}</T>}
    </View>
  );
}

export function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={{ padding: 32, alignItems: 'center', gap: 8 }}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <T v="h2">{title}</T>
      <T v="muted" style={{ textAlign: 'center' }}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 18, ...shadow },
  button: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
  },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.md },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});
