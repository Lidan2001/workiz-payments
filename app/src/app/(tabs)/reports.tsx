import React, { useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatCents, type PaymentMethod, type PaymentStatus } from '@workiz/shared';
import { PaymentRow } from '@/components/PaymentRow';
import { Banner, Card, Chip, Empty, Loading, T } from '@/components/ui';
import type { ReportFilters } from '@/lib/api';
import { useReport } from '@/lib/queries';
import { colors } from '@/lib/theme';

type Preset = 'today' | '7d' | '30d' | 'all' | 'custom';

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fmtDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function ReportsScreen() {
  const [preset, setPreset] = useState<Preset>('7d');
  const [customFrom, setCustomFrom] = useState(() => addDays(new Date(), -7));
  const [customTo, setCustomTo] = useState(() => new Date());
  const [method, setMethod] = useState<PaymentMethod | undefined>();
  const [status, setStatus] = useState<PaymentStatus | undefined>();
  const [picking, setPicking] = useState<'from' | 'to' | null>(null); // iOS inline picker

  // Filters are the React Query cache key: changing a chip refetches page 1 with the new filters.
  const filters = useMemo<ReportFilters>(() => {
    const now = new Date();
    let from: Date | undefined;
    let to: Date | undefined;
    if (preset === 'today') from = startOfDay(now);
    else if (preset === '7d') from = startOfDay(addDays(now, -6));
    else if (preset === '30d') from = startOfDay(addDays(now, -29));
    else if (preset === 'custom') {
      from = startOfDay(customFrom);
      to = endOfDay(customTo);
    }
    return { from: from?.toISOString(), to: to?.toISOString(), method, status };
  }, [preset, customFrom, customTo, method, status]);

  const report = useReport(filters);
  const items = report.data?.pages.flatMap((p) => p.items) ?? [];
  const totals = report.data?.pages[0]?.totals;

  function pickDate(which: 'from' | 'to') {
    const current = which === 'from' ? customFrom : customTo;
    const apply = (d: Date) => (which === 'from' ? setCustomFrom(d) : setCustomTo(d));
    setPreset('custom');
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: current, mode: 'date', maximumDate: new Date(), onChange: (_, d) => d && apply(d) });
    } else {
      setPicking((p) => (p === which ? null : which));
    }
  }

  const header = (
    <View style={{ gap: 14, paddingBottom: 8 }}>
      <T v="title">Reports</T>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['today', '7d', '30d', 'all'] as const).map((p) => (
          <Chip key={p} selected={preset === p} onPress={() => setPreset(p)} label={{ today: 'Today', '7d': '7 days', '30d': '30 days', all: 'All time' }[p]} />
        ))}
        <Chip icon="calendar" selected={preset === 'custom'} onPress={() => pickDate('from')} label="Custom" />
      </View>

      {preset === 'custom' && (
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <DateButton label="From" date={customFrom} onPress={() => pickDate('from')} active={picking === 'from'} />
          <Ionicons name="arrow-forward" size={16} color={colors.muted} />
          <DateButton label="To" date={customTo} onPress={() => pickDate('to')} active={picking === 'to'} />
        </View>
      )}
      {Platform.OS === 'ios' && picking && (
        <DateTimePicker
          value={picking === 'from' ? customFrom : customTo}
          mode="date"
          display="inline"
          maximumDate={new Date()}
          onChange={(_, d) => d && (picking === 'from' ? setCustomFrom(d) : setCustomTo(d))}
        />
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Any method" selected={!method} onPress={() => setMethod(undefined)} />
        <Chip label="Card" icon="card" selected={method === 'card'} onPress={() => setMethod('card')} />
        <Chip label="Check" icon="document-text" selected={method === 'check'} onPress={() => setMethod('check')} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Any status" selected={!status} onPress={() => setStatus(undefined)} />
        <Chip label="Approved" icon="checkmark-circle" selected={status === 'approved'} onPress={() => setStatus('approved')} />
        <Chip label="Declined" icon="close-circle" selected={status === 'declined'} onPress={() => setStatus('declined')} />
      </View>

      <Card style={{ gap: 12, backgroundColor: colors.ink }}>
        <T v="label" style={{ color: colors.mutedOnDark }}>Total collected (approved)</T>
        <T v="big" style={{ color: colors.accent, fontSize: 34 }} adjustsFontSizeToFit numberOfLines={1}>
          {formatCents(totals?.approvedCents ?? 0)}
        </T>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[
            { l: 'Payments', v: String(totals?.count ?? 0) },
            { l: 'Card', v: formatCents(totals?.byMethod.card.cents ?? 0) },
            { l: 'Check', v: formatCents(totals?.byMethod.check.cents ?? 0) },
            { l: 'Declined', v: String(totals?.declinedCount ?? 0) },
          ].map((x) => (
            <View key={x.l}>
              <T style={{ color: '#fff', fontWeight: '800' }}>{x.v}</T>
              <T v="muted" style={{ color: colors.mutedOnDark }}>{x.l}</T>
            </View>
          ))}
        </View>
      </Card>

      {report.isError && (
        <Banner text={report.error instanceof Error ? report.error.message : 'Could not load payments'} action={{ label: 'Retry', onPress: () => void report.refetch() }} />
      )}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <Card style={{ paddingVertical: 4, marginBottom: 10 }}>
            <PaymentRow p={item} />
          </Card>
        )}
        ListEmptyComponent={
          report.isPending ? <Loading /> : report.isError ? undefined : <Empty icon="search" title="No payments found" text="Try a wider date range or clear the filters." />
        }
        ListFooterComponent={report.isFetchingNextPage ? <Loading /> : undefined}
        onEndReachedThreshold={0.4}
        onEndReached={() => report.hasNextPage && !report.isFetchingNextPage && void report.fetchNextPage()}
        refreshing={report.isRefetching && !report.isFetchingNextPage}
        onRefresh={() => void report.refetch()}
        keyboardShouldPersistTaps="handled"
      />
    </SafeAreaView>
  );
}

function DateButton({ label, date, onPress, active }: { label: string; date: Date; onPress: () => void; active: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={{ flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1.5, borderColor: active ? colors.ink : colors.line }}
    >
      <T v="label">{label}</T>
      <T style={{ fontWeight: '700' }}>{fmtDate(date)}</T>
    </Pressable>
  );
}
