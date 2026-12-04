import React, { useState } from 'react';
import { Alert, Pressable, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatCents } from '@workiz/shared';
import { Bars, Ring, SplitBar } from '@/components/charts';
import { PaymentRow } from '@/components/PaymentRow';
import { Banner, Button, Card, Empty, IconBadge, Loading, Screen, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { shortDay } from '@/lib/format';
import { useLatest, useStats } from '@/lib/queries';
import { DAILY_GOAL_CENTS, colors } from '@/lib/theme';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function HomeScreen() {
  const { state, signOut } = useAuth();
  const stats = useStats();
  const latest = useLatest();
  const { width } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);

  const name = state.status === 'in' ? state.user.name.split(' ')[0] : '';
  const s = stats.data;

  async function refresh() {
    setRefreshing(true);
    await Promise.all([stats.refetch(), latest.refetch()]);
    setRefreshing(false);
  }

  function confirmSignOut() {
    Alert.alert('Sign out', 'You will need to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  }

  const goal = s ? s.today.approvedCents / DAILY_GOAL_CENTS : 0;
  const delta = s ? s.today.approvedCents - s.yesterdayApprovedCents : 0;
  const cardCents = s?.today.byMethod.card.cents ?? 0;
  const checkCents = s?.today.byMethod.check.cents ?? 0;

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <T v="muted">{greeting()}</T>
          <T v="title">{name || 'Technician'} 👋</T>
        </View>
        <Pressable onPress={confirmSignOut} accessibilityLabel="Sign out" style={{ padding: 12, backgroundColor: colors.white, borderRadius: 16 }}>
          <Ionicons name="log-out-outline" size={22} color={colors.ink} />
        </Pressable>
      </View>

      {stats.isError && (
        <Banner text={stats.error instanceof Error ? stats.error.message : 'Could not load stats'} action={{ label: 'Retry', onPress: () => void stats.refetch() }} />
      )}

      {/* Hero: dark card with the yellow progress ring, like the Workiz site hero */}
      <Card style={{ alignItems: 'center', gap: 14, backgroundColor: colors.ink, paddingVertical: 24 }}>
        <T v="label" style={{ color: colors.mutedOnDark }}>Collected today</T>
        {stats.isPending ? (
          <Loading color={colors.accent} />
        ) : (
          <>
            <Ring progress={goal} size={170} stroke={15}>
              <T v="big" style={{ fontSize: 28, color: colors.white }} adjustsFontSizeToFit numberOfLines={1}>
                {formatCents(s?.today.approvedCents ?? 0)}
              </T>
              <T v="muted" style={{ color: colors.mutedOnDark }}>of {formatCents(DAILY_GOAL_CENTS)} goal</T>
            </Ring>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: 'rgba(255,255,255,0.08)',
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 999,
              }}
            >
              <Ionicons name={delta >= 0 ? 'trending-up' : 'trending-down'} size={18} color={delta >= 0 ? '#4ADE80' : '#F87171'} />
              <T v="muted" style={{ color: delta >= 0 ? '#4ADE80' : '#F87171', fontWeight: '700' }}>
                {delta >= 0 ? '+' : '−'}
                {formatCents(Math.abs(delta))} vs yesterday
              </T>
            </View>
          </>
        )}
      </Card>

      <View style={{ flexDirection: 'row', gap: 12 }}>
        {[
          { label: 'Payments', value: String(s?.today.count ?? 0), icon: 'receipt' as const },
          { label: 'Success', value: s?.successRate == null ? '—' : `${Math.round(s.successRate * 100)}%`, icon: 'checkmark-circle' as const },
          { label: 'Average', value: s?.averageCents == null ? '—' : formatCents(s.averageCents), icon: 'stats-chart' as const },
        ].map((t) => (
          <Card key={t.label} style={{ flex: 1, padding: 14, gap: 6 }}>
            <IconBadge name={t.icon} size={34} />
            <T style={{ fontSize: 18, fontWeight: '800' }} adjustsFontSizeToFit numberOfLines={1}>{t.value}</T>
            <T v="muted">{t.label}</T>
          </Card>
        ))}
      </View>

      <Card style={{ gap: 12 }}>
        <T v="h2">Last 7 days</T>
        {s ? (
          <Bars width={width - 40 - 36} data={s.days.map((d) => ({ label: shortDay(d.date), value: d.approvedCents }))} />
        ) : (
          <Loading />
        )}
      </Card>

      <Card style={{ gap: 10 }}>
        <T v="h2">Card vs check today</T>
        <SplitBar a={cardCents} b={checkCents} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T v="muted"><Ionicons name="ellipse" size={10} color={colors.ink} /> Card {formatCents(cardCents)}</T>
          <T v="muted"><Ionicons name="ellipse" size={10} color={colors.accent} /> Check {formatCents(checkCents)}</T>
        </View>
      </Card>

      <Card style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T v="h2">Latest payments</T>
          <Pressable onPress={() => router.navigate('/reports')} hitSlop={8}>
            <T style={{ color: colors.blue, fontWeight: '700' }}>See all</T>
          </Pressable>
        </View>
        {latest.isPending ? (
          <Loading />
        ) : latest.isError ? (
          <Banner text="Could not load payments" action={{ label: 'Retry', onPress: () => void latest.refetch() }} />
        ) : latest.data.items.length === 0 ? (
          <>
            <Empty icon="wallet-outline" title="No payments yet" text="Collect your first payment with the + button." />
            <Button title="Add payment" icon="add" onPress={() => router.push('/payment/new')} />
          </>
        ) : (
          latest.data.items.map((p) => <PaymentRow key={p.id} p={p} />)
        )}
      </Card>
    </Screen>
  );
}
