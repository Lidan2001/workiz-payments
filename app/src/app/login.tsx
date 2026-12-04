import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LoginSchema } from '@workiz/shared';
import { Banner, Button, Screen, T, TextField, type TextInputRef } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FONT, colors } from '@/lib/theme';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passRef = useRef<TextInputRef>(null);

  async function submit() {
    setFormError(null);
    const parsed = LoginSchema.safeParse({ email, password }); // same schema the server uses
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await signIn(parsed.data.email, parsed.data.password);
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll={false} edges={['top', 'bottom']} bg={colors.ink}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 30 }}>
        <View style={{ alignItems: 'center', gap: 14 }}>
          {/* Wordmark badge in the Workiz yellow */}
          <View style={{ backgroundColor: colors.accent, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10 }}>
            <T style={{ fontSize: 26, fontWeight: '800', letterSpacing: 2, color: colors.ink }}>WORKIZ</T>
          </View>
          <T v="title" style={{ color: colors.white }}>Payments</T>
          <T v="muted" style={{ color: colors.mutedOnDark }}>Collect payments in the field</T>
        </View>

        <View style={{ gap: 14 }}>
          {formError && <Banner text={formError} />}
          <TextField
            dark
            label="Email"
            value={email}
            onChangeText={setEmail}
            error={errors.email}
            placeholder="tech@workiz.com"
            autoCapitalize="none"
            keyboardType="email-address"
            textContentType="username"
            returnKeyType="next"
            onSubmitEditing={() => passRef.current?.focus()}
          />
          <TextField
            dark
            label="Password"
            ref={passRef}
            value={password}
            onChangeText={setPassword}
            error={errors.password}
            placeholder="••••••••"
            secureTextEntry={!show}
            autoCapitalize="none"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            right={
              <Pressable onPress={() => setShow((s) => !s)} hitSlop={10}>
                <Ionicons name={show ? 'eye-off' : 'eye'} size={20} color={colors.muted} />
              </Pressable>
            }
          />
          <Button title="Sign in" onPress={submit} loading={busy} />
        </View>
        <T v="muted" style={{ textAlign: 'center', color: colors.mutedOnDark, fontFamily: FONT }}>Demo account: tech@workiz.com</T>
      </KeyboardAvoidingView>
    </Screen>
  );
}
