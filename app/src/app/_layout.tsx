import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  GoogleSansFlex_400Regular,
  GoogleSansFlex_500Medium,
  GoogleSansFlex_600SemiBold,
  GoogleSansFlex_700Bold,
  GoogleSansFlex_800ExtraBold,
} from '@expo-google-fonts/google-sans-flex';
import { AuthProvider, useAuth } from '@/lib/auth';
import { queryClient } from '@/lib/queries';
import { FONT } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { state } = useAuth();
  const ready = state.status !== 'loading' && fontsReady;

  // Keep the splash screen up until we know whether a saved session exists AND the font is loaded
  // (no login-screen flash, no text that changes font after it appears).
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Route guards: signed-in users can never reach login, signed-out users can never reach the app. */}
      <Stack.Protected guard={state.status === 'in'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="payment/new" options={{ presentation: 'modal', gestureEnabled: false }} />
        <Stack.Screen name="payment/scan" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
      </Stack.Protected>
      <Stack.Protected guard={state.status === 'out'}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  // One family, several weights: the style prop fontWeight then picks the right face.
  const [fontsLoaded, fontError] = useFonts([
    {
      fontFamily: FONT,
      fontDefinitions: [
        { path: GoogleSansFlex_400Regular, weight: 400 },
        { path: GoogleSansFlex_500Medium, weight: 500 },
        { path: GoogleSansFlex_600SemiBold, weight: 600 },
        { path: GoogleSansFlex_700Bold, weight: 700 },
        { path: GoogleSansFlex_800ExtraBold, weight: 800 },
      ],
    },
  ]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <StatusBar style="dark" />
            <RootNavigator fontsReady={fontsLoaded || !!fontError} />
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
