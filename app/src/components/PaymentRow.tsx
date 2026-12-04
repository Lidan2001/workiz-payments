import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatCents, type Payment } from '@workiz/shared';
import { BRAND_LABEL, formatDateTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import { T } from './ui';

const REASONS: Record<string, string> = { card_declined: 'Card declined', insufficient_funds: 'Insufficient funds' };

export function PaymentRow({ p }: { p: Payment }) {
  const approved = p.status === 'approved';
  const detail =
    p.method === 'card'
      ? `${BRAND_LABEL[p.cardBrand ?? 'unknown'] ?? 'Card'} •••• ${p.last4}`
      : `Check #${p.checkNumber} • ${p.accountLast4 ? `••${p.accountLast4}` : ''}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <View
        style={{
          width: 42,
          height: 42,
          borderRadius: 21,
          backgroundColor: approved ? colors.primarySoft : colors.dangerSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons
          name={p.method === 'card' ? 'card' : 'document-text'}
          size={20}
          color={approved ? colors.primary : colors.danger}
        />
      </View>
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: '700' }} numberOfLines={1}>{p.customerName}</T>
        <T v="muted" numberOfLines={1}>
          {detail} • {formatDateTime(p.createdAt)}
        </T>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <T style={{ fontWeight: '800', color: approved ? colors.ink : colors.danger, textDecorationLine: approved ? 'none' : 'line-through' }}>
          {formatCents(p.amountCents)}
        </T>
        <T v="muted" style={{ color: approved ? colors.success : colors.danger, fontWeight: '600' }}>
          {approved ? 'Approved' : REASONS[p.declineReason ?? ''] ?? 'Declined'}
        </T>
      </View>
    </View>
  );
}
