import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface StoredVoicePreference {
  presetId: string;
  voiceId: string;
  voiceName: string;
  rate: number;
  pitch: number;
}

export interface VoicePresetOption {
  id: string;
  label: string;
  rate: number;
  pitch: number;
}

export interface VoiceRateOption {
  value: number;
  label: string;
  tag: string;
}

export interface VoicePitchOption {
  value: number;
  label: string;
}

export interface DeviceVoiceOption {
  identifier: string;
  name: string;
  displayLabel: string;
  language: string;
  quality: string;
  isMatchingLocale: boolean;
}

export interface AisaNeuralVoice {
  id: string;
  name: string;
  gender: 'FEMALE' | 'MALE';
  accent: 'Indian' | 'Global';
  tagline: string;
}

export const DEFAULT_NEURAL_VOICE_ID = 'ananya';

export const AISA_NEURAL_VOICES: AisaNeuralVoice[] = [
  { id: 'ananya', name: 'Ananya', gender: 'FEMALE', accent: 'Indian', tagline: 'Warm & Friendly' },
  { id: 'aarav', name: 'Aarav', gender: 'MALE', accent: 'Indian', tagline: 'Calm & Confident' },
  { id: 'kavya', name: 'Kavya', gender: 'FEMALE', accent: 'Indian', tagline: 'Bright & Energetic' },
  { id: 'arjun', name: 'Arjun', gender: 'MALE', accent: 'Indian', tagline: 'Clear & Professional' },
  { id: 'aarti', name: 'Aarti', gender: 'FEMALE', accent: 'Indian', tagline: 'Crisp & Expressive' },
  { id: 'kunal', name: 'Kunal', gender: 'MALE', accent: 'Indian', tagline: 'Deep & Steady' },
  { id: 'swara', name: 'Swara', gender: 'FEMALE', accent: 'Indian', tagline: 'Classic & Soft' },
  { id: 'rehaan', name: 'Rehaan', gender: 'MALE', accent: 'Indian', tagline: 'Smooth & Conversational' },
  { id: 'ava', name: 'Ava', gender: 'FEMALE', accent: 'Global', tagline: 'Natural International' },
  { id: 'andrew', name: 'Andrew', gender: 'MALE', accent: 'Global', tagline: 'Warm International' },
];

export function getNeuralVoiceById(id?: string | null): AisaNeuralVoice {
  const key = String(id || '').trim().toLowerCase();
  return AISA_NEURAL_VOICES.find((v) => v.id === key) || AISA_NEURAL_VOICES[0];
}

export const DEFAULT_VOICE_PREFERENCE: StoredVoicePreference = {
  presetId: 'natural',
  voiceId: DEFAULT_NEURAL_VOICE_ID,
  voiceName: 'Ananya',
  rate: 1.0,
  pitch: 1.0,
};

export const VOICE_PRESETS: VoicePresetOption[] = [
  { id: 'natural', label: 'Natural', rate: 1.0, pitch: 1.0 },
  { id: 'calm', label: 'Deep / Calm', rate: 0.92, pitch: 0.85 },
  { id: 'energetic', label: 'Energetic', rate: 1.15, pitch: 1.12 },
  { id: 'clearSlow', label: 'Clear Slow', rate: 0.82, pitch: 1.0 },
];

export const VOICE_SPEED_OPTIONS: VoiceRateOption[] = [
  { value: 0.8, label: '0.8x', tag: 'Slow' },
  { value: 1.0, label: '1.0x', tag: 'Normal' },
  { value: 1.25, label: '1.25x', tag: 'Fast' },
  { value: 1.5, label: '1.5x', tag: 'Very Fast' },
];

export const VOICE_PITCH_OPTIONS: VoicePitchOption[] = [
  { value: 0.85, label: 'Deep / Low' },
  { value: 1.0, label: 'Natural' },
  { value: 1.15, label: 'Bright / High' },
];

export function getSpeechModule(): typeof import('expo-speech') | null {
  if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExpoSpeech')) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-speech') as typeof import('expo-speech');
  } catch {
    return null;
  }
}

export function formatVoiceDisplayLabel(rawName: string, identifier: string, quality: string): string {
  const source = (rawName || identifier || '').trim();
  if (!source) return 'System Voice';

  // Apple identifiers like com.apple.voice.enhanced.en-IN.Rishi
  const appleMatch = source.match(/\.([A-Za-z0-9_-]+)$/);
  if (source.startsWith('com.apple.') && appleMatch?.[1]) {
    const nice = appleMatch[1].replace(/[_-]+/g, ' ');
    return quality === 'Enhanced' ? `${nice} (Enhanced)` : nice;
  }

  // Google Android TTS names like hi-in-x-hia-local / en-in-x-ene-network
  const androidMatch = source.match(/^[a-z]{2}-[a-z]{2}-x-([a-z0-9]+)-(local|network)$/i);
  if (androidMatch) {
    const code = androidMatch[1].toUpperCase();
    const mode = androidMatch[2].toLowerCase() === 'network' ? 'HD' : 'Local';
    return `Voice ${code} (${mode})`;
  }

  return quality === 'Enhanced' && !source.toLowerCase().includes('enhanced')
    ? `${source} (Enhanced)`
    : source;
}

function normalizeLangTag(tag?: string): string {
  return (tag || '').trim().toLowerCase().replace(/_/g, '-');
}

export async function loadDeviceVoices(targetLocale: string): Promise<DeviceVoiceOption[]> {
  const speech = getSpeechModule();
  const targetNorm = normalizeLangTag(targetLocale);
  const targetBase = targetNorm.split('-')[0] || 'en';

  let rawVoices: Array<{
    identifier?: string;
    name?: string;
    language?: string;
    quality?: string;
  }> = [];

  if (speech && typeof speech.getAvailableVoicesAsync === 'function') {
    try {
      rawVoices = await speech.getAvailableVoicesAsync();
    } catch {
      rawVoices = [];
    }
  }

  if (
    rawVoices.length === 0 &&
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window
  ) {
    try {
      rawVoices = window.speechSynthesis.getVoices().map((v) => ({
        identifier: v.voiceURI || v.name,
        name: v.name,
        language: v.lang,
        quality: v.localService ? 'Default' : 'Enhanced',
      }));
    } catch {
      rawVoices = [];
    }
  }

  const seen = new Set<string>();
  const mapped: DeviceVoiceOption[] = [];

  for (const v of rawVoices) {
    const identifier = (v.identifier || v.name || '').trim();
    if (!identifier || seen.has(identifier)) continue;
    seen.add(identifier);

    const lang = (v.language || '').trim();
    const langNorm = normalizeLangTag(lang);
    const langBase = langNorm.split('-')[0];
    const isMatchingLocale =
      langNorm === targetNorm || (Boolean(targetBase) && langBase === targetBase);
    const quality = String(v.quality || 'Default');

    mapped.push({
      identifier,
      name: (v.name || identifier).trim(),
      displayLabel: formatVoiceDisplayLabel(v.name || '', identifier, quality),
      language: lang || targetLocale,
      quality,
      isMatchingLocale,
    });
  }

  return mapped.sort((a, b) => {
    if (a.isMatchingLocale !== b.isMatchingLocale) {
      return a.isMatchingLocale ? -1 : 1;
    }
    const aExact = normalizeLangTag(a.language) === targetNorm;
    const bExact = normalizeLangTag(b.language) === targetNorm;
    if (aExact !== bExact) return aExact ? -1 : 1;
    if (a.quality !== b.quality) {
      return a.quality === 'Enhanced' ? -1 : 1;
    }
    return a.displayLabel.localeCompare(b.displayLabel);
  });
}

export function detectMatchingPresetId(rate: number, pitch: number): string {
  const matched = VOICE_PRESETS.find(
    (p) => Math.abs(p.rate - rate) < 0.02 && Math.abs(p.pitch - pitch) < 0.02
  );
  return matched ? matched.id : 'custom';
}

export function formatVoicePreferenceSummary(
  pref: StoredVoicePreference,
  systemDefaultLabel: string
): string {
  const preset = VOICE_PRESETS.find((p) => p.id === pref.presetId);
  const styleLabel = preset ? preset.label : 'Custom';
  const speedLabel = `${Number(pref.rate || 1).toFixed(pref.rate % 1 === 0 ? 1 : 2).replace(/\.?0+$/, '')}x`;
  const voiceLabel = pref.voiceName || systemDefaultLabel;
  return `${styleLabel} • ${speedLabel} • ${voiceLabel}`;
}

export function getSamplePhraseForLanguage(languageCode: string): string {
  switch (languageCode) {
    case 'hi':
      return 'नमस्ते, मैं AISA हूँ। मैं आपकी कैसे मदद कर सकती हूँ?';
    case 'mr':
      return 'नमस्कार, मी AISA आहे. मी तुम्हाला कशी मदत करू शकते?';
    case 'bn':
      return 'নমস্কার, আমি AISA। আমি আপনাকে কীভাবে সাহায্য করতে পারি?';
    case 'ta':
      return 'வணக்கம், நான் AISA. நான் உங்களுக்கு எப்படி உதவ முடியும்?';
    case 'te':
      return 'నమస్కారం, నేను AISA. నేను మీకు ఎలా సహాయం చేయగలను?';
    case 'gu':
      return 'નમસ્તે, હું AISA છું. હું તમને કેવી રીતે મદદ કરી શકું?';
    case 'pa':
      return 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਮੈਂ AISA ਹਾਂ। ਮੈਂ ਤੁਹਾਡੀ ਕਿਵੇਂ ਮਦਦ ਕਰ ਸਕਦੀ ਹਾਂ?';
    case 'kn':
      return 'ನಮಸ್ಕಾರ, ನಾನು AISA. ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?';
    case 'ml':
      return 'നമസ്കാരം, ഞാൻ AISA ആണ്. എനിക്ക് നിങ്ങളെ എങ്ങനെ സഹായിക്കാം?';
    case 'ar':
      return 'مرحباً، أنا AISA. كيف يمكنني مساعدتك اليوم؟';
    case 'es':
      return 'Hola, soy AISA. ¿Cómo puedo ayudarte hoy?';
    case 'fr':
      return 'Bonjour, je suis AISA. Comment puis-je vous aider aujourd’hui ?';
    case 'de':
      return 'Hallo, ich bin AISA. Wie kann ich Ihnen heute helfen?';
    case 'pt':
      return 'Olá, eu sou a AISA. Como posso ajudar você hoje?';
    case 'ru':
      return 'Привет, я AISA. Чем я могу помочь вам сегодня?';
    case 'ja':
      return 'こんにちは、AISAです。今日はどのようなお手伝いができますか？';
    case 'zh':
      return '你好，我是 AISA。今天我能帮你什么？';
    default:
      return 'Hello, I am AISA. How can I help you today?';
  }
}
