import React, { useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { parseCardText, parseCheckText } from '@workiz/shared';
import { Banner, Button, T } from '@/components/ui';
import { getOcrService, type ScanKind } from '@/lib/ocr';
import { publishScan } from '@/lib/scanBus';
import { colors } from '@/lib/theme';

/**
 * Full-screen camera. Flow: capture (or pick a photo) -> OCR service -> pure parser -> publish -> go back.
 * The payment form receives the parsed fields; the user can always correct them.
 */
export default function ScanScreen() {
  const { kind: rawKind } = useLocalSearchParams<{ kind?: string }>();
  const kind: ScanKind = rawKind === 'check' ? 'check' : 'card';
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ocr = getOcrService();

  async function process(uri: string) {
    setBusy(true);
    setError(null);
    try {
      const lines = await ocr.extractText(uri, kind);
      if (kind === 'card') {
        const data = parseCardText(lines);
        if (!data.cardNumber && !data.expMonth) throw new ScanError("Couldn't read the card. Hold it flat, fill the frame and avoid glare.");
        publishScan({ kind: 'card', data });
      } else {
        const data = parseCheckText(lines);
        if (!data.routingNumber) throw new ScanError("Couldn't find the routing number. Make sure the bottom line of the check is sharp and inside the frame.");
        publishScan({ kind: 'check', data });
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      router.back();
    } catch (e) {
      setError(e instanceof ScanError ? e.message : 'Scanning failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function capture() {
    if (busy || !cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8, skipProcessing: Platform.OS === 'android' });
      await process(photo.uri);
    } catch {
      setError('Could not take the picture. Please try again.');
    }
  }

  async function pickFromLibrary() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!res.canceled && res.assets[0]) await process(res.assets[0].uri);
  }

  if (!permission) return <View style={{ flex: 1, backgroundColor: '#000' }} />;

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.permission}>
        <View style={{ alignItems: 'center', gap: 12, padding: 24 }}>
          <Ionicons name="camera" size={48} color={colors.primary} />
          <T v="h2">Camera access needed</T>
          <T v="muted" style={{ textAlign: 'center' }}>
            Workiz Payments uses the camera only to read a {kind === 'card' ? 'card' : 'check'}. Photos are processed on your phone.
          </T>
          {permission.canAskAgain ? (
            <Button title="Allow camera" onPress={() => void requestPermission()} />
          ) : (
            <Button title="Open settings" onPress={() => void Linking.openSettings()} />
          )}
          <Button title="Choose a photo instead" variant="ghost" icon="images" onPress={() => void pickFromLibrary()} />
          <Button title="Cancel" variant="ghost" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  const aspect = kind === 'card' ? 1.586 : 2.4; // ID-1 card ratio / typical check ratio
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
        <View style={{ width: '88%', aspectRatio: aspect, borderRadius: 18, borderWidth: 3, borderColor: 'rgba(255,255,255,0.95)' }} />
      </View>

      <SafeAreaView style={{ flex: 1, justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
          <Pressable onPress={() => router.back()} accessibilityLabel="Close camera" style={styles.round}>
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
          {ocr.name === 'mock' && (
            <View style={styles.pill}>
              <T v="muted" style={{ color: '#fff', fontWeight: '700' }}>Demo OCR</T>
            </View>
          )}
        </View>

        <View style={{ padding: 20, gap: 14 }}>
          {error && <Banner text={error} />}
          <T style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>
            {kind === 'card' ? 'Place the front of the card inside the frame' : 'Place the check inside the frame, with the numbers at the bottom'}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' }}>
            <Pressable onPress={() => void pickFromLibrary()} style={styles.round} accessibilityLabel="Choose photo">
              <Ionicons name="images" size={24} color="#fff" />
            </Pressable>
            <Pressable onPress={() => void capture()} disabled={busy} accessibilityLabel="Take picture" style={styles.shutter}>
              {busy ? <Ionicons name="hourglass" size={28} color={colors.ink} /> : <View style={styles.shutterInner} />}
            </Pressable>
            <View style={{ width: 48 }} />
          </View>
          {busy && <T style={{ color: '#fff', textAlign: 'center' }}>Reading…</T>}
        </View>
      </SafeAreaView>
    </View>
  );
}

class ScanError extends Error {}

const styles = StyleSheet.create({
  permission: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center' },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  pill: { backgroundColor: 'rgba(245,158,11,0.9)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  shutter: { width: 76, height: 76, borderRadius: 38, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 62, height: 62, borderRadius: 31, borderWidth: 3, borderColor: colors.ink, backgroundColor: '#fff' },
});
