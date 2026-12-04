import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Platform, Pressable, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import {
  CreatePaymentSchema,
  detectBrand,
  formatCents,
  normalizeDigits,
  parseAmountToCents,
  type Payment,
} from '@workiz/shared';
import { Banner, Button, Card, Screen, T, TextField } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import {
  BRAND_LABEL,
  formatCardNumber,
  formatExpiry,
  parseExpiry,
  sanitizeAmountInput,
} from '@/lib/format';
import { onPaymentCreated } from '@/lib/queries';
import { takeScan } from '@/lib/scanBus';
import { FONT, colors, radius } from '@/lib/theme';

type Method = 'card' | 'check';
// 0 amount+customer, 1 payment type, 2 details, 3 review, 4 result
type Step = 0 | 1 | 2 | 3 | 4;
const STEP_TITLES = ['Amount', 'Payment type', 'Details', 'Review'];

const EMPTY = { amount: '', customer: '', method: null as Method | null, number: '', expiry: '', cvv: '', holder: '', routing: '', account: '', checkNo: '' };

export default function AddPaymentScreen() {
  const [step, setStep] = useState<Step>(0);
  const [f, setF] = useState(EMPTY);
  const [checkScanned, setCheckScanned] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<Payment | null>(null);
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) => setF((p) => ({ ...p, [k]: v }));
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  // ---- Receive results from the camera screen (runs each time this screen regains focus) ------
  useFocusEffect(
    useCallback(() => {
      const scan = takeScan();
      if (!scan) return;
      if (scan.kind === 'card') {
        const d = scan.data;
        setF((p) => ({
          ...p,
          number: d.cardNumber ? formatCardNumber(d.cardNumber) : p.number,
          expiry: d.expMonth && d.expYear ? `${String(d.expMonth).padStart(2, '0')}/${String(d.expYear % 100).padStart(2, '0')}` : p.expiry,
          holder: d.cardholderName ?? p.holder,
        }));
      } else {
        const d = scan.data;
        setF((p) => ({ ...p, routing: d.routingNumber ?? '', account: d.accountNumber ?? '', checkNo: d.checkNumber ?? '' }));
        setCheckScanned(true);
      }
    }, []),
  );

  // ---- Validation: the SAME zod schema the server uses -----------------------------------------
  const amountCents = parseAmountToCents(f.amount);
  const parsed = useMemo(() => {
    const base = { amountCents: amountCents ?? Number.NaN, customerName: f.customer.trim() };
    const exp = parseExpiry(f.expiry);
    const candidate =
      f.method === 'check'
        ? { ...base, method: 'check', routingNumber: f.routing, accountNumber: f.account, checkNumber: f.checkNo }
        : {
            ...base,
            method: 'card',
            cardholderName: f.holder.trim() || f.customer.trim(),
            cardNumber: normalizeDigits(f.number),
            expMonth: exp?.month ?? 0,
            expYear: exp?.year ?? 0,
            cvv: f.cvv,
          };
    return CreatePaymentSchema.safeParse(candidate);
  }, [f, amountCents]);

  const errors = useMemo(() => {
    const out: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) out[String(i.path[0])] ??= i.message;
    if (amountCents == null) out.amountCents = f.amount ? 'Enter an amount between $0.01 and $50,000' : 'Enter the amount to charge';
    if (f.method === 'card' && !parseExpiry(f.expiry)) out.expYear = f.expiry ? 'Use the format MM/YY' : 'Enter the expiry date';
    return out;
  }, [parsed, amountCents, f.amount, f.method, f.expiry]);

  const showErr = (key: string, ...alsoKeys: string[]) => {
    const k = [key, ...alsoKeys].find((x) => touched[x] || touched.__all);
    return k ? errors[key] : undefined;
  };
  const stepFields: Record<number, string[]> = {
    0: ['amountCents', 'customerName'],
    2: f.method === 'check' ? ['routingNumber', 'accountNumber', 'checkNumber'] : ['cardNumber', 'expYear', 'cvv'],
  };
  const stepValid = (s: number) => !(stepFields[s] ?? []).some((k) => errors[k]);

  // ---- Idempotency key: one per distinct payment attempt ---------------------------------------
  // Retries of the SAME payment reuse the key (no double charge); editing any field makes a new key.
  const keyRef = useRef(Crypto.randomUUID());
  const payloadSig = JSON.stringify(parsed.success ? parsed.data : null);
  useEffect(() => {
    keyRef.current = Crypto.randomUUID();
  }, [payloadSig]);

  function next() {
    if (step === 0 || step === 2) {
      setTouched((t) => ({ ...t, ...Object.fromEntries((stepFields[step] ?? []).map((k) => [k, true])) }));
      if (!stepValid(step)) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
        return;
      }
    }
    setStep((s) => Math.min(4, s + 1) as Step);
  }

  function back() {
    if (step === 0) return close();
    setError(null);
    setStep((s) => (s - 1) as Step);
  }

  function close() {
    const dirty = f.amount || f.customer || f.number || f.routing;
    if (!dirty || step === 4) return router.back();
    Alert.alert('Discard payment?', 'The details you entered will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  }

  async function charge() {
    if (!parsed.success || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const { payment } = await api.createPayment(parsed.data, keyRef.current, (n) => setNotice(`Connection problem — retrying (${n}/3)…`));
      onPaymentCreated(payment); // Home stats + latest update immediately
      void Haptics.notificationAsync(payment.status === 'approved' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setResult(payment);
      setStep(4);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'unknown', 'Something went wrong.'));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    } finally {
      setSubmitting(false);
      setNotice(null);
    }
  }

  const brand = BRAND_LABEL[detectBrand(normalizeDigits(f.number))] ?? 'Card';

  // ---- Result screen -----------------------------------------------------------------------------
  if (step === 4 && result) {
    return (
      <ResultView
        payment={result}
        onDone={() => router.back()}
        onAnother={() => {
          setF(EMPTY);
          setTouched({});
          setCheckScanned(false);
          setResult(null);
          keyRef.current = Crypto.randomUUID();
          setStep(0);
        }}
        onTryAgain={() => {
          // A declined payment is final: another attempt is a NEW payment, so it gets a new key.
          setF((p) => ({ ...EMPTY, amount: p.amount, customer: p.customer }));
          setTouched({});
          setCheckScanned(false);
          setResult(null);
          keyRef.current = Crypto.randomUUID();
          setStep(1);
        }}
      />
    );
  }

  return (
    <Screen edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} keyboard contentStyle={{ paddingTop: Platform.OS === 'ios' ? 24 : 20 }}>
      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={back} hitSlop={10} accessibilityLabel={step === 0 ? 'Close' : 'Back'} style={{ padding: 8, marginLeft: -8 }}>
          <Ionicons name={step === 0 ? 'close' : 'arrow-back'} size={26} color={colors.ink} />
        </Pressable>
        <T v="h2">New payment</T>
        <View style={{ width: 34 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {STEP_TITLES.map((t, i) => (
          <View key={t} style={{ flex: 1, gap: 6 }}>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= step ? colors.accent : colors.line }} />
            <T v="muted" style={{ fontWeight: i === step ? '800' : '500', color: i === step ? colors.ink : colors.muted }}>{t}</T>
          </View>
        ))}
      </View>

      {/* Step 0: amount + customer */}
      {step === 0 && (
        <>
          <Card style={{ gap: 6, alignItems: 'center', paddingVertical: 28 }}>
            <T v="label">Amount to charge</T>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <T v="big" style={{ color: f.amount ? colors.ink : '#C5CCDC' }}>$</T>
              <TextInput
                value={f.amount}
                onChangeText={(t) => set('amount', sanitizeAmountInput(t))}
                onBlur={() => touch('amountCents')}
                placeholder="0.00"
                placeholderTextColor="#C5CCDC"
                keyboardType="decimal-pad"
                autoFocus
                accessibilityLabel="Amount"
                style={{ fontSize: 38, fontWeight: '800', color: colors.ink, minWidth: 120, textAlign: 'left', letterSpacing: -1, fontFamily: FONT }}
              />
            </View>
            {showErr('amountCents') && <T v="muted" style={{ color: colors.danger }}>{showErr('amountCents')}</T>}
          </Card>
          <TextField
            label="Customer name"
            value={f.customer}
            onChangeText={(t) => set('customer', t)}
            onBlur={() => touch('customerName')}
            error={showErr('customerName')}
            placeholder="e.g. Dana Cohen"
            autoCapitalize="words"
            returnKeyType="done"
          />
          <Button title="Continue" onPress={next} />
        </>
      )}

      {/* Step 1: payment type */}
      {step === 1 && (
        <>
          <T v="h2">How is the customer paying {formatCents(amountCents ?? 0)}?</T>
          {(
            [
              { m: 'card' as const, icon: 'card' as const, title: 'Credit card', text: 'Scan the card with the camera or type it in' },
              { m: 'check' as const, icon: 'document-text' as const, title: 'Check', text: 'Scan the check to read routing, account and check number' },
            ]
          ).map((o) => (
            <Card
              key={o.m}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                set('method', o.m);
                setStep(2);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 2, borderColor: f.method === o.m ? colors.accent : 'transparent' }}
            >
              <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={o.icon} size={26} color={colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <T v="h2">{o.title}</T>
                <T v="muted">{o.text}</T>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </Card>
          ))}
        </>
      )}

      {/* Step 2: card details */}
      {step === 2 && f.method === 'card' && (
        <>
          <Button title="Scan card with camera" icon="scan" variant="secondary" onPress={() => router.push({ pathname: '/payment/scan', params: { kind: 'card' } })} />
          <T v="muted" style={{ textAlign: 'center' }}>or enter the details manually</T>
          <TextField
            label="Card number"
            value={f.number}
            onChangeText={(t) => set('number', formatCardNumber(t))}
            onBlur={() => touch('cardNumber')}
            error={showErr('cardNumber')}
            placeholder="1234 5678 9012 3456"
            keyboardType="number-pad"
            maxLength={23}
            textContentType="creditCardNumber"
            right={f.number.length > 3 ? <T v="muted" style={{ fontWeight: '700' }}>{brand}</T> : undefined}
          />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <TextField
              style={{ flex: 1 }}
              label="Expiry"
              value={f.expiry}
              onChangeText={(t) => set('expiry', formatExpiry(t))}
              onBlur={() => touch('expYear')}
              error={showErr('expYear')}
              placeholder="MM/YY"
              keyboardType="number-pad"
              maxLength={5}
            />
            <TextField
              style={{ flex: 1 }}
              label="CVV"
              value={f.cvv}
              onChangeText={(t) => set('cvv', t.replace(/\D/g, '').slice(0, 4))}
              onBlur={() => touch('cvv')}
              error={showErr('cvv')}
              placeholder={brand === 'Amex' ? '4 digits' : '3 digits'}
              keyboardType="number-pad"
              secureTextEntry
              hint="Never stored"
            />
          </View>
          <TextField
            label="Cardholder name (optional)"
            value={f.holder}
            onChangeText={(t) => set('holder', t)}
            placeholder={f.customer || 'Same as customer'}
            autoCapitalize="words"
            error={showErr('cardholderName')}
          />
          <Button title="Review" onPress={next} />
        </>
      )}

      {/* Step 2: check details (scan only; extracted values can be corrected) */}
      {step === 2 && f.method === 'check' && (
        <>
          {!checkScanned ? (
            <Card style={{ alignItems: 'center', gap: 12, paddingVertical: 28 }}>
              <Ionicons name="document-text" size={44} color={colors.ink} />
              <T v="h2">Scan the check</T>
              <T v="muted" style={{ textAlign: 'center' }}>
                Lay the check flat and fit it in the frame, with the number line at the bottom. We read the routing, account and check numbers for you.
              </T>
              <Button title="Open camera" icon="scan" onPress={() => router.push({ pathname: '/payment/scan', params: { kind: 'check' } })} style={{ alignSelf: 'stretch' }} />
            </Card>
          ) : (
            <>
              <Banner kind="info" text="Check the numbers below against the check. Fix anything that was misread." />
              <TextField
                label="Routing number"
                value={f.routing}
                onChangeText={(t) => set('routing', t.replace(/\D/g, '').slice(0, 9))}
                onBlur={() => touch('routingNumber')}
                error={showErr('routingNumber')}
                keyboardType="number-pad"
                placeholder="9 digits"
              />
              <TextField
                label="Account number"
                value={f.account}
                onChangeText={(t) => set('account', t.replace(/\D/g, '').slice(0, 17))}
                onBlur={() => touch('accountNumber')}
                error={showErr('accountNumber')}
                keyboardType="number-pad"
                placeholder="4–17 digits"
              />
              <TextField
                label="Check number"
                value={f.checkNo}
                onChangeText={(t) => set('checkNo', t.replace(/\D/g, '').slice(0, 6))}
                onBlur={() => touch('checkNumber')}
                error={showErr('checkNumber')}
                keyboardType="number-pad"
                placeholder="1–6 digits"
              />
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Button title="Rescan" icon="refresh" variant="ghost" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/payment/scan', params: { kind: 'check' } })} />
                <Button title="Review" style={{ flex: 1 }} onPress={next} />
              </View>
            </>
          )}
        </>
      )}

      {/* Step 3: review */}
      {step === 3 && parsed.success && (
        <>
          <Card style={{ gap: 14 }}>
            <View style={{ alignItems: 'center', gap: 4 }}>
              <T v="label">You are charging</T>
              <T v="big">{formatCents(parsed.data.amountCents)}</T>
            </View>
            <Row k="Customer" v={parsed.data.customerName} />
            {parsed.data.method === 'card' ? (
              <>
                <Row k="Method" v={`${brand} •••• ${normalizeDigits(f.number).slice(-4)}`} />
                <Row k="Expires" v={f.expiry} />
              </>
            ) : (
              <>
                <Row k="Method" v={`Check #${parsed.data.checkNumber}`} />
                <Row k="Routing" v={`•••••${parsed.data.routingNumber.slice(-4)}`} />
                <Row k="Account" v={`••••${parsed.data.accountNumber.slice(-4)}`} />
              </>
            )}
          </Card>
          {error && (
            <Banner
              text={
                error.status === 0 || error.retryable
                  ? `${error.message} Tap "Try again" — you will not be charged twice.`
                  : error.fields
                    ? Object.values(error.fields).join(' • ')
                    : error.message
              }
            />
          )}
          {notice && <Banner kind="warn" text={notice} />}
          <Button
            title={error ? 'Try again' : `Charge ${formatCents(parsed.data.amountCents)}`}
            icon="lock-closed"
            loading={submitting}
            onPress={() => void charge()}
          />
          <T v="muted" style={{ textAlign: 'center' }}>Full card numbers and CVV are never stored.</T>
        </>
      )}
    </Screen>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <T v="muted">{k}</T>
      <T style={{ fontWeight: '700' }}>{v}</T>
    </View>
  );
}

function ResultView({ payment, onDone, onAnother, onTryAgain }: { payment: Payment; onDone: () => void; onAnother: () => void; onTryAgain: () => void }) {
  const approved = payment.status === 'approved';
  const scale = useRef(new Animated.Value(0.4)).current;
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [scale, fade]);

  return (
    <Screen scroll={false} edges={['top', 'bottom']} contentStyle={{ padding: 24, justifyContent: 'center', gap: 24 }}>
      <Animated.View style={{ alignItems: 'center', gap: 14, opacity: fade, transform: [{ scale }] }}>
        <View style={{ width: 110, height: 110, borderRadius: 55, alignItems: 'center', justifyContent: 'center', backgroundColor: approved ? colors.successSoft : colors.dangerSoft }}>
          <Ionicons name={approved ? 'checkmark-circle' : 'close-circle'} size={84} color={approved ? colors.success : colors.danger} />
        </View>
        <T v="title">{approved ? 'Payment approved' : 'Payment declined'}</T>
        <T v="big" style={{ fontSize: 34 }}>{formatCents(payment.amountCents)}</T>
        <T v="muted" style={{ textAlign: 'center' }}>
          {approved
            ? `${payment.customerName} • ${payment.method === 'card' ? `${BRAND_LABEL[payment.cardBrand ?? 'unknown']} •••• ${payment.last4}` : `Check #${payment.checkNumber}`}`
            : payment.declineReason === 'insufficient_funds'
              ? 'The account has insufficient funds. Ask for another payment method.'
              : 'The card was declined. Ask the customer for another payment method.'}
        </T>
      </Animated.View>
      <View style={{ gap: 12 }}>
        {approved ? (
          <>
            <Button title="Done" onPress={onDone} />
            <Button title="Add another payment" variant="ghost" onPress={onAnother} />
          </>
        ) : (
          <>
            <Button title="Try another method" onPress={onTryAgain} />
            <Button title="Close" variant="ghost" onPress={onDone} />
          </>
        )}
      </View>
    </Screen>
  );
}
