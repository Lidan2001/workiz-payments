import { NativeModules } from 'react-native';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { MOCK_CARD_LINES, MOCK_CHECK_LINES } from '@workiz/shared';

export type ScanKind = 'card' | 'check';

/**
 * The ONLY thing the rest of the app knows about OCR: "give me an image, I give you text lines".
 * Parsing those lines into fields lives in @workiz/shared (pure + unit tested), so swapping the engine
 * (ML Kit, a cloud API, a mock) never touches screens or parsers.
 */
export interface OcrService {
  readonly name: 'mlkit' | 'mock';
  extractText(imageUri: string, kind: ScanKind): Promise<string[]>;
}

/** Real, on-device OCR (Google ML Kit). Images never leave the phone. Needs a dev build / APK. */
class MlKitOcrService implements OcrService {
  readonly name = 'mlkit' as const;
  async extractText(imageUri: string): Promise<string[]> {
    const result = await TextRecognition.recognize(imageUri);
    return result.blocks.flatMap((b) => b.lines.map((l) => l.text));
  }
}

/** Returns believable sample text. Used in Expo Go (no native ML Kit) and for demos/tests. */
class MockOcrService implements OcrService {
  readonly name = 'mock' as const;
  async extractText(_imageUri: string, kind: ScanKind): Promise<string[]> {
    await new Promise((r) => setTimeout(r, 900)); // feel like real work
    return kind === 'card' ? MOCK_CARD_LINES : MOCK_CHECK_LINES;
  }
}

let instance: OcrService | null = null;

/**
 * Factory + singleton: chooses the engine once. Native ML Kit is only present in a custom build, so in
 * Expo Go (or when EXPO_PUBLIC_OCR=mock) we transparently fall back to the mock.
 */
export function getOcrService(): OcrService {
  if (!instance) {
    const forceMock = process.env.EXPO_PUBLIC_OCR === 'mock';
    instance = !forceMock && NativeModules.TextRecognition ? new MlKitOcrService() : new MockOcrService();
  }
  return instance;
}
