import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from 'expo-audio';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { LanguageOption } from '../constants/i18n';
import { voiceApi } from '../services/aiMallApi';
import { updatePersonalizations } from '../services/userWorkspaceApi';
import {
  AISA_NEURAL_VOICES,
  StoredVoicePreference,
  getNeuralVoiceById,
  getSpeechModule,
} from '../utils/voiceSettings';

type VoiceModePhase = 'idle' | 'listening' | 'recording' | 'thinking' | 'speaking' | 'muted';

interface LiveVoiceTurnMessage {
  id: string;
  backendId?: string;
  role: 'user' | 'assistant';
  text: string;
}

interface LiveVoiceModalProps {
  visible: boolean;
  onClose: () => void;
  sessionId: string | null;
  history: { role: 'user' | 'assistant'; content: string }[];
  language: LanguageOption;
  voicePref: StoredVoicePreference;
  onUpdateVoicePref: (patch: Partial<StoredVoicePreference>) => Promise<void> | void;
  onTurnCompleted: (turn: {
    sessionId: string;
    userMessage: LiveVoiceTurnMessage;
    assistantMessage: LiveVoiceTurnMessage;
  }) => void;
  onQuotaBlocked?: (kind: 'guest' | 'free') => void;
}

function getSpeechRecModule():
  | typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule
  | null {
  if (Platform.OS === 'web') return null;
  if (!requireOptionalNativeModule('ExpoSpeechRecognition')) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech-recognition') as typeof import('expo-speech-recognition');
    return mod.ExpoSpeechRecognitionModule;
  } catch {
    return null;
  }
}

async function fileUriToBase64(uri: string): Promise<string> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const idx = raw.indexOf(',');
      resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
    };
    reader.onerror = () => reject(new Error('Failed to read voice clip.'));
    reader.readAsDataURL(blob);
  });
}

export function LiveVoiceModal({
  visible,
  onClose,
  sessionId,
  history,
  language,
  voicePref,
  onUpdateVoicePref,
  onTurnCompleted,
  onQuotaBlocked,
}: LiveVoiceModalProps) {
  const { user, isAuthenticated, updateLocalUser } = useAuth();
  const { colors } = useTheme();

  const [phase, setPhase] = useState<VoiceModePhase>('idle');
  const [showCaptions, setShowCaptions] = useState(true);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [userCaption, setUserCaption] = useState('');
  const [aiCaption, setAiCaption] = useState('');
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const [usingTapRecorder, setUsingTapRecorder] = useState(false);

  const activeSessionIdRef = useRef<string | null>(sessionId);
  const historyRef = useRef(history);
  const visibleRef = useRef(visible);
  const mutedRef = useRef(false);
  const phaseRef = useRef<VoiceModePhase>('idle');
  const turnSeqRef = useRef(0);
  const latestTranscriptRef = useRef('');
  const submittedTranscriptRef = useRef(false);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startListeningRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    activeSessionIdRef.current = sessionId;
    historyRef.current = history;
    visibleRef.current = visible;
    phaseRef.current = phase;
  }, [sessionId, history, visible, phase]);

  const selectedVoice = getNeuralVoiceById(
    voicePref.voiceId || String(user?.personalizations?.voiceId || '')
  );

  const player = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(player);
  const chimePlayer = useAudioPlayer(require('../../assets/sounds/voice_chime.mp3'));
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  // Smooth glowing orb animations
  const [breathAnim] = useState(() => new Animated.Value(1));
  const [ringAnim] = useState(() => new Animated.Value(0));
  const [voiceLevelAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathAnim, {
          toValue: 1.08,
          duration: phase === 'thinking' ? 700 : 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(breathAnim, {
          toValue: 0.96,
          duration: phase === 'thinking' ? 700 : 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible, phase, breathAnim]);

  useEffect(() => {
    if (!visible || (phase !== 'listening' && phase !== 'speaking')) {
      ringAnim.setValue(0);
      return;
    }
    const pulse = Animated.loop(
      Animated.timing(ringAnim, {
        toValue: 1,
        duration: phase === 'speaking' ? 1300 : 1800,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      })
    );
    pulse.start();
    return () => pulse.stop();
  }, [visible, phase, ringAnim]);

  const clearTimers = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopAllAudioAndRecognition = useCallback(() => {
    clearTimers();
    const speechMod = getSpeechRecModule();
    if (speechMod) {
      try {
        speechMod.stop();
      } catch {
        // Ignore
      }
    }
    try {
      player.pause();
    } catch {
      // Ignore
    }
    const speech = getSpeechModule();
    if (speech) {
      void speech.stop().catch(() => {});
    }
    voiceLevelAnim.setValue(0);
  }, [clearTimers, player, voiceLevelAnim]);

  const scheduleNextListen = useCallback(
    (delayMs = 350) => {
      clearTimers();
      if (!visibleRef.current || mutedRef.current) return;
      restartTimerRef.current = setTimeout(() => {
        if (!visibleRef.current || mutedRef.current) return;
        void startListeningRef.current();
      }, delayMs);
    },
    [clearTimers]
  );

  const submitVoiceTurn = useCallback(
    async (input: { text?: string; audioBase64?: string; mimeType?: string }) => {
      const seq = turnSeqRef.current + 1;
      turnSeqRef.current = seq;
      clearTimers();
      setErrorNote(null);
      setPhase('thinking');
      if (input.text) {
        setUserCaption(input.text);
      } else {
        setUserCaption('Processing voice...');
      }

      try {
        const res = await voiceApi.converse({
          ...(input.text ? { text: input.text } : {}),
          ...(input.audioBase64
            ? {
                audioBase64: input.audioBase64,
                mimeType: input.mimeType || 'audio/m4a',
                fileName: `live_voice_${Date.now()}.m4a`,
              }
            : {}),
          sessionId: activeSessionIdRef.current,
          history: historyRef.current.slice(-24),
          language: language.name,
          languageCode: language.ttsLocale || 'en-IN',
          whisperLanguage: language.whisperCode,
          voiceId: selectedVoice.id,
          rate: voicePref.rate || 1.0,
          pitch: voicePref.pitch || 1.0,
        });

        if (!visibleRef.current || turnSeqRef.current !== seq) return;

        if (res.empty || !res.reply) {
          setUserCaption('');
          scheduleNextListen(300);
          return;
        }

        const sid = res.sessionId || activeSessionIdRef.current || `sess_${Date.now()}`;
        activeSessionIdRef.current = sid;
        setUserCaption(res.transcript || input.text || '');
        setAiCaption(res.reply);

        onTurnCompleted({
          sessionId: sid,
          userMessage: {
            id: res.userMessageId || `user_${Date.now()}`,
            backendId: res.userMessageId,
            role: 'user',
            text: res.transcript || input.text || '',
          },
          assistantMessage: {
            id: res.messageId || `ai_${Date.now() + 1}`,
            backendId: res.messageId,
            role: 'assistant',
            text: res.reply,
          },
        });

        // Switch iOS/Android audio routing to loudspeaker before playback
        setPhase('speaking');
        if (Platform.OS !== 'web') {
          await setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: true,
          }).catch(() => {});
        }
        if (!visibleRef.current || turnSeqRef.current !== seq) return;

        if (res.audioDataUri) {
          player.replace({ uri: res.audioDataUri });
          player.play();
          return;
        }

        // Graceful fallback to on-device speech if Azure TTS returned empty
        const speech = getSpeechModule();
        if (speech) {
          speech.speak(res.reply, {
            language: language.sttLocale || language.ttsLocale || 'en-IN',
            rate: voicePref.rate || 1.0,
            pitch: voicePref.pitch || 1.0,
            onDone: () => {
              if (visibleRef.current && turnSeqRef.current === seq) {
                scheduleNextListen(350);
              }
            },
            onError: () => {
              if (visibleRef.current && turnSeqRef.current === seq) {
                scheduleNextListen(450);
              }
            },
          });
          return;
        }

        scheduleNextListen(600);
      } catch (err) {
        if (!visibleRef.current || turnSeqRef.current !== seq) return;
        const msg = err instanceof Error ? err.message : 'Unable to reach voice service.';
        if (/GUEST_CHAT_LIMIT_REACHED|4 free/i.test(msg)) {
          stopAllAudioAndRecognition();
          onClose();
          onQuotaBlocked?.('guest');
          return;
        }
        if (
          /FREE_CHAT_LIMIT_REACHED|DAILY_FUP_LIMIT_REACHED|VOICE_QUOTA_EXCEEDED|voice minutes|voice quota|upgrade your plan|Upgrade to AISA/i.test(
            msg
          )
        ) {
          stopAllAudioAndRecognition();
          onClose();
          onQuotaBlocked?.('free');
          return;
        }
        setErrorNote(msg);
        scheduleNextListen(1600);
      }
    },
    [
      clearTimers,
      language.name,
      language.sttLocale,
      language.ttsLocale,
      language.whisperCode,
      onClose,
      onQuotaBlocked,
      onTurnCompleted,
      player,
      scheduleNextListen,
      selectedVoice.id,
      stopAllAudioAndRecognition,
      voicePref.pitch,
      voicePref.rate,
    ]
  );

  const startListening = useCallback(async () => {
    try {
      chimePlayer.seekTo(0);
      chimePlayer.play();
    } catch {
      // Ignore chime playback errors
    }
    if (!visibleRef.current || mutedRef.current) return;
    clearTimers();
    latestTranscriptRef.current = '';
    submittedTranscriptRef.current = false;
    setErrorNote(null);

    const speechMod = getSpeechRecModule();
    if (
      Platform.OS !== 'web' &&
      speechMod &&
      speechMod.isRecognitionAvailable() &&
      language.code !== 'sa'
    ) {
      setUsingTapRecorder(false);
      try {
        const perm = await speechMod.requestPermissionsAsync();
        if (!visibleRef.current) return;
        if (!perm.granted) {
          Alert.alert(
            'Microphone Permission',
            'Please allow microphone and speech recognition access in Settings to use Live Voice Mode.'
          );
          onClose();
          return;
        }

        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        }).catch(() => {});
        if (!visibleRef.current || mutedRef.current) return;

        setPhase('listening');
        speechMod.start({
          lang: language.sttLocale || language.ttsLocale || 'en-IN',
          interimResults: true,
          continuous: false,
          addsPunctuation: true,
          maxAlternatives: 1,
        });
        return;
      } catch {
        // Fall through to tap-to-record Whisper fallback
      }
    }

    // Fallback when native speech recognition isn't available
    setUsingTapRecorder(true);
    setPhase('idle');
  }, [clearTimers, language.code, language.sttLocale, language.ttsLocale, onClose]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Listen to ExpoSpeechRecognition events ONLY while this modal is open
  useEffect(() => {
    if (!visible) return;
    const speechMod = getSpeechRecModule();
    if (!speechMod) return;

    const commitCurrentTranscript = () => {
      if (submittedTranscriptRef.current) return;
      const text = latestTranscriptRef.current.trim();
      if (!text) return;
      submittedTranscriptRef.current = true;
      clearTimers();
      try {
        speechMod.stop();
      } catch {
        // Ignore
      }
      void submitVoiceTurn({ text });
    };

    const resultSub = speechMod.addListener('result', (event) => {
      if (!visibleRef.current || phaseRef.current !== 'listening') return;
      const transcript = (event.results?.[0]?.transcript || '').trim();
      if (!transcript) return;
      latestTranscriptRef.current = transcript;
      setUserCaption(transcript);

      if (event.isFinal) {
        commitCurrentTranscript();
        return;
      }

      // Auto-commit quickly after ~850ms of silence following partial speech
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = setTimeout(() => {
        commitCurrentTranscript();
      }, 850);
    });

    const volumeSub = speechMod.addListener('volumechange', (event) => {
      if (!visibleRef.current || phaseRef.current !== 'listening') return;
      const normalized = Math.min(1, Math.max(0, (event.value + 1) / 10));
      Animated.timing(voiceLevelAnim, {
        toValue: normalized,
        duration: 90,
        useNativeDriver: true,
      }).start();
    });

    const endSub = speechMod.addListener('end', () => {
      if (!visibleRef.current || phaseRef.current !== 'listening') return;
      voiceLevelAnim.setValue(0);
      if (submittedTranscriptRef.current) return;
      const text = latestTranscriptRef.current.trim();
      if (text) {
        submittedTranscriptRef.current = true;
        clearTimers();
        void submitVoiceTurn({ text });
      } else if (!mutedRef.current) {
        // iOS/Android timed out waiting for speech -> gently re-arm listening
        scheduleNextListen(200);
      }
    });

    const errorSub = speechMod.addListener('error', (event) => {
      if (!visibleRef.current || phaseRef.current !== 'listening') return;
      voiceLevelAnim.setValue(0);
      if (submittedTranscriptRef.current) return;
      const code = String(event?.error || '').toLowerCase();
      if (
        code.includes('no-speech') ||
        code.includes('aborted') ||
        code.includes('audio-capture') ||
        code === '7'
      ) {
        if (!mutedRef.current) scheduleNextListen(500);
        return;
      }
      setErrorNote('Having trouble hearing you. Tap the orb to speak again.');
      setPhase('idle');
    });

    return () => {
      resultSub.remove();
      volumeSub.remove();
      endSub.remove();
      errorSub.remove();
    };
  }, [clearTimers, scheduleNextListen, submitVoiceTurn, visible, voiceLevelAnim]);

  // Auto-loop back to listening as soon as AISA finishes speaking
  useEffect(() => {
    if (!visible) return;
    if (playerStatus.didJustFinish && phaseRef.current === 'speaking') {
      if (!mutedRef.current) {
        scheduleNextListen(180);
      } else {
        setPhase('muted');
      }
    }
  }, [playerStatus.didJustFinish, scheduleNextListen, visible]);

  // Open / close lifecycle
  useEffect(() => {
    if (visible) {
      mutedRef.current = false;
      turnSeqRef.current += 1;
      const timer = setTimeout(() => {
        if (!visibleRef.current) return;
        setUserCaption('');
        setAiCaption('');
        setErrorNote(null);
        setVoicePickerOpen(false);
        void startListeningRef.current();
      }, 20);
      return () => clearTimeout(timer);
    }
    turnSeqRef.current += 1;
    stopAllAudioAndRecognition();
    if (Platform.OS !== 'web') {
      void setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
    }
    return undefined;
  }, [visible, stopAllAudioAndRecognition]);

  const handleToggleMute = () => {
    if (mutedRef.current) {
      mutedRef.current = false;
      setPhase('listening');
      void startListening();
    } else {
      mutedRef.current = true;
      turnSeqRef.current += 1;
      stopAllAudioAndRecognition();
      setPhase('muted');
    }
  };

  const handleOrbPress = async () => {
    // Tap orb while AISA is speaking -> instant barge-in interruption!
    if (phase === 'speaking') {
      turnSeqRef.current += 1;
      stopAllAudioAndRecognition();
      mutedRef.current = false;
      void startListening();
      return;
    }

    // Tap orb while listening with partial speech -> send immediately!
    if (phase === 'listening' && latestTranscriptRef.current.trim()) {
      const text = latestTranscriptRef.current.trim();
      submittedTranscriptRef.current = true;
      stopAllAudioAndRecognition();
      void submitVoiceTurn({ text });
      return;
    }

    // Fallback tap-to-record flow when on-device speech recognition isn't available
    if (usingTapRecorder) {
      if (phase === 'recording') {
        try {
          await recorder.stop();
          const uri = recorder.uri;
          if (uri) {
            const b64 = await fileUriToBase64(uri);
            void submitVoiceTurn({ audioBase64: b64, mimeType: 'audio/m4a' });
          } else {
            setPhase('idle');
          }
        } catch {
          setPhase('idle');
        }
        return;
      }
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone Permission', 'Please allow microphone access to use Live Voice.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => {});
      await recorder.prepareToRecordAsync();
      recorder.record();
      setPhase('recording');
      return;
    }

    if (phase === 'muted' || phase === 'idle') {
      mutedRef.current = false;
      void startListening();
    }
  };

  const handleSelectVoice = async (voiceId: string) => {
    const v = getNeuralVoiceById(voiceId);
    setVoicePickerOpen(false);
    await onUpdateVoicePref({ voiceId: v.id, voiceName: v.name });
    updateLocalUser({
      personalizations: { ...(user?.personalizations || {}), voiceId: v.id },
    });
    if (isAuthenticated) {
      try {
        await updatePersonalizations({ voiceId: v.id });
      } catch {
        // Non-blocking sync
      }
    }
  };

  const handleEndCall = () => {
    turnSeqRef.current += 1;
    stopAllAudioAndRecognition();
    onClose();
  };

  const statusLabel =
    phase === 'listening'
      ? 'Listening...'
      : phase === 'recording'
        ? 'Recording... Tap orb to send'
        : phase === 'thinking'
          ? 'Thinking...'
          : phase === 'speaking'
            ? `${selectedVoice.name} is speaking • Tap to interrupt`
            : phase === 'muted'
              ? 'Microphone muted'
              : usingTapRecorder
                ? 'Tap orb to speak'
                : 'Tap orb to start speaking';

  const orbColors: [string, string, string] =
    phase === 'speaking'
      ? ['#6366F1', '#8B5CF6', '#EC4899']
      : phase === 'thinking'
        ? ['#4F46E5', '#7C3AED', '#2563EB']
        : phase === 'muted'
          ? ['#475569', '#64748B', '#334155']
          : ['#4F46E5', '#6366F1', '#38BDF8'];

  const dynamicOrbScale = Animated.multiply(
    breathAnim,
    voiceLevelAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 1.18],
    })
  );

  const ringScale = ringAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.65],
  });
  const ringOpacity = ringAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.42, 0.15, 0],
  });

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={handleEndCall}
    >
      <LinearGradient
        colors={colors.isDark ? ['#090B1A', '#121733', '#0B0F24'] : ['#EEF2FF', '#F5F3FF', '#E0E7FF']}
        style={styles.root}
      >
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          {/* Top Bar */}
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={() => setVoicePickerOpen(true)}
              activeOpacity={0.82}
              style={[
                styles.voicePill,
                {
                  backgroundColor: colors.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.85)',
                  borderColor: colors.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(99,102,241,0.2)',
                },
              ]}
            >
              <Ionicons name="sparkles" size={14} color={colors.primary} />
              <Text style={[styles.voicePillText, { color: colors.textDark }]}>
                {selectedVoice.name} • {selectedVoice.accent}
              </Text>
              <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setShowCaptions((prev) => !prev)}
              activeOpacity={0.8}
              style={[
                styles.iconPill,
                {
                  backgroundColor: showCaptions
                    ? colors.primary
                    : colors.isDark
                      ? 'rgba(255,255,255,0.08)'
                      : 'rgba(255,255,255,0.85)',
                },
              ]}
              accessibilityLabel="Toggle live captions"
            >
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={18}
                color={showCaptions ? '#FFFFFF' : colors.textDark}
              />
            </TouchableOpacity>
          </View>

          {/* Center Animated Voice Orb */}
          <View style={styles.centerArea}>
            <View style={styles.orbContainer}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.orbRing,
                  {
                    borderColor: phase === 'speaking' ? '#A855F7' : '#6366F1',
                    transform: [{ scale: ringScale }],
                    opacity: ringOpacity,
                  },
                ]}
              />
              <TouchableOpacity
                onPress={() => void handleOrbPress()}
                activeOpacity={0.9}
                accessibilityRole="button"
                accessibilityLabel={statusLabel}
              >
                <Animated.View style={{ transform: [{ scale: dynamicOrbScale }] }}>
                  <LinearGradient
                    colors={orbColors}
                    start={{ x: 0.1, y: 0.1 }}
                    end={{ x: 0.9, y: 0.9 }}
                    style={styles.orb}
                  >
                    {phase === 'thinking' ? (
                      <ActivityIndicator size="large" color="#FFFFFF" />
                    ) : (
                      <Ionicons
                        name={
                          phase === 'speaking'
                            ? 'volume-high'
                            : phase === 'muted'
                              ? 'mic-off'
                              : 'mic'
                        }
                        size={44}
                        color="#FFFFFF"
                      />
                    )}
                  </LinearGradient>
                </Animated.View>
              </TouchableOpacity>
            </View>

            <Text style={[styles.statusText, { color: colors.textDark }]}>{statusLabel}</Text>
            <Text style={[styles.subHint, { color: colors.textMuted }]}>
              AISA™ Live Voice • English, Hindi & Hinglish
            </Text>

            {errorNote ? (
              <Text style={styles.errorText}>{errorNote}</Text>
            ) : null}

            {/* Live Captions */}
            {showCaptions && (userCaption || aiCaption) ? (
              <View
                style={[
                  styles.captionCard,
                  {
                    backgroundColor: colors.isDark
                      ? 'rgba(255,255,255,0.06)'
                      : 'rgba(255,255,255,0.82)',
                    borderColor: colors.isDark
                      ? 'rgba(255,255,255,0.12)'
                      : 'rgba(99,102,241,0.16)',
                  },
                ]}
              >
                {userCaption ? (
                  <Text
                    style={[styles.userCaptionText, { color: colors.textMuted }]}
                    numberOfLines={3}
                  >
                    You: {userCaption}
                  </Text>
                ) : null}
                {aiCaption ? (
                  <Text
                    style={[styles.aiCaptionText, { color: colors.textDark }]}
                    numberOfLines={4}
                  >
                    {aiCaption}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Bottom Call Controls */}
          <View style={styles.bottomBar}>
            <TouchableOpacity
              onPress={handleToggleMute}
              activeOpacity={0.82}
              style={[
                styles.controlBtn,
                {
                  backgroundColor:
                    phase === 'muted'
                      ? '#EF4444'
                      : colors.isDark
                        ? 'rgba(255,255,255,0.12)'
                        : 'rgba(255,255,255,0.92)',
                },
              ]}
              accessibilityLabel={phase === 'muted' ? 'Unmute microphone' : 'Mute microphone'}
            >
              <Ionicons
                name={phase === 'muted' ? 'mic-off' : 'mic'}
                size={24}
                color={phase === 'muted' ? '#FFFFFF' : colors.textDark}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleEndCall}
              activeOpacity={0.85}
              style={styles.endCallBtn}
              accessibilityLabel="End live voice conversation"
            >
              <Ionicons name="close" size={28} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* Inline Voice Picker Sheet */}
          {voicePickerOpen ? (
            <View style={styles.pickerOverlay}>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => setVoicePickerOpen(false)}
              />
              <View
                style={[
                  styles.pickerSheet,
                  {
                    backgroundColor: colors.cardBg,
                    borderColor: colors.cardBorder,
                  },
                ]}
              >
                <View style={styles.pickerHeader}>
                  <Text style={[styles.pickerTitle, { color: colors.textDark }]}>
                    Choose Agent Voice
                  </Text>
                  <TouchableOpacity onPress={() => setVoicePickerOpen(false)}>
                    <Ionicons name="close" size={20} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
                <ScrollView style={styles.pickerScroll} showsVerticalScrollIndicator={false}>
                  {AISA_NEURAL_VOICES.map((v) => {
                    const active = v.id === selectedVoice.id;
                    return (
                      <TouchableOpacity
                        key={v.id}
                        onPress={() => void handleSelectVoice(v.id)}
                        activeOpacity={0.8}
                        style={[
                          styles.pickerRow,
                          {
                            backgroundColor: active ? colors.pillBg : colors.surfaceBg,
                            borderColor: active ? colors.primary : colors.borderLight,
                          },
                        ]}
                      >
                        <View style={styles.flex}>
                          <Text style={[styles.pickerName, { color: colors.textDark }]}>
                            {v.name}
                          </Text>
                          <Text style={[styles.pickerMeta, { color: colors.textMuted }]}>
                            {v.tagline} • {v.accent} {v.gender === 'MALE' ? 'Male' : 'Female'}
                          </Text>
                        </View>
                        {active ? (
                          <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          ) : null}
        </SafeAreaView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 20 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  voicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  voicePillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  iconPill: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  orbContainer: {
    width: 210,
    height: 210,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbRing: {
    position: 'absolute',
    width: 158,
    height: 158,
    borderRadius: 79,
    borderWidth: 3,
  },
  orb: {
    width: 152,
    height: 152,
    borderRadius: 76,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#6366F1',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  statusText: {
    marginTop: 24,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  subHint: {
    marginTop: 6,
    fontSize: 12.5,
    textAlign: 'center',
  },
  errorText: {
    marginTop: 10,
    fontSize: 12.5,
    color: '#EF4444',
    textAlign: 'center',
  },
  captionCard: {
    marginTop: 22,
    width: '100%',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  userCaptionText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  aiCaptionText: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 32,
    paddingBottom: 24,
  },
  controlBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  endCallBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#EF4444',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pickerOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 26,
    maxHeight: '68%',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  pickerScroll: {
    maxHeight: 380,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    gap: 10,
  },
  flex: { flex: 1 },
  pickerName: { fontSize: 13.5, fontWeight: '700' },
  pickerMeta: { fontSize: 11.5, marginTop: 2 },
});
