import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Clipboard,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioStream,
} from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AppHeader } from '../components/AppHeader';
import { AppTextInput as TextInput } from '../components/AppTextInput';
import { ClarifyingQuestionsCard } from '../components/ClarifyingQuestionsCard';
import { ensureDeviceFolderPermission } from '../components/DeviceFolderPermissionModal';
import { GoogleVoiceWave } from '../components/GoogleVoiceWave';
import { LoginRequiredModal } from '../components/LoginRequiredModal';
import { UploadAnalyzeModal } from '../components/UploadAnalyzeModal';
import { MarkdownMessage } from '../components/MarkdownMessage';
import { TranslationStrings } from '../constants/i18n';
import { COLORS } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  buildClarifyingSystemInstruction,
  parseClarifyingMessage,
  parseFollowUpSuggestions,
} from '../utils/clarifyingQuestions';
import {
  getSpeechNormalizedLevel,
  hasSpeechEnergy,
  pcmInt16ToWavDataUri,
} from '../utils/audioWav';
import { dismissKeyboardOnOutsideTap } from '../utils/keyboardDismiss';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

const SUGGESTION_ITEMS: Array<{
  key: keyof TranslationStrings;
  icon: IoniconName;
}> = [
  { key: 'suggestionEmail', icon: 'mail-outline' },
  { key: 'suggestionPlan', icon: 'briefcase-outline' },
  { key: 'suggestionExplain', icon: 'bulb-outline' },
  { key: 'suggestionProblem', icon: 'extension-puzzle-outline' },
];
import { API_BASE_URL } from '../constants/env';
import {
  ChatSession,
  continueSharedChatSession,
  deleteChatMessage,
  deleteChatSession,
  getChatSessionMessages,
  getChatSessions,
  renameChatSession,
  sendChatMessage,
  shareChatSession,
  submitMessageFeedback,
  voiceApi,
} from '../services/aiMallApi';
import {
  getStoredPendingShareId,
  setStoredPendingShareId,
} from '../services/secureStorage';
import { getNotifications } from '../services/userWorkspaceApi';
import { getNeuralVoiceById, getSpeechModule } from '../utils/voiceSettings';
import {
  addTelemetryBreadcrumb,
  recordNonFatalError,
  telemetry,
} from '../services/firebaseTelemetry';
import { LiveVoiceModal } from '../components/LiveVoiceModal';

interface ChatBranchVersion {
  id: string;
  branchMessages: ChatMessage[];
  createdAt: number;
}

interface ChatMessage {
  id: string;
  backendId?: string;
  role: 'user' | 'assistant';
  text: string;
  versions?: ChatBranchVersion[];
  attachment?: {
    kind: 'image' | 'document';
    name: string;
    uri: string;
  };
}

interface AttachedItem {
  kind: 'image' | 'document';
  name: string;
  uri: string;
  mimeType: string;
  base64Data: string;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const AISA_LOGO = require('../../assets/aisa-logo.png');

async function copyTextToClipboard(text: string): Promise<void> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  Clipboard.setString(text);
}

function resolveDeviceLocale(): string {
  try {
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language;
    }
    const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
    if (intlLocale) return intlLocale;
  } catch {
    // Fallback below
  }
  return 'en-US';
}

function composeVoiceTranscript(
  prefix: string,
  committed: string,
  current: string
): string {
  return [prefix, committed, current]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
}

interface WebSpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
  }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionModule():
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

function getDocumentPickerModule(): typeof import('expo-document-picker') | null {
  const available =
    Platform.OS === 'web' ||
    Boolean(requireOptionalNativeModule('ExpoDocumentPicker'));
  if (!available) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-document-picker') as typeof import('expo-document-picker');
  } catch {
    return null;
  }
}

async function uriToBase64(uri: string): Promise<string> {
  const response = await fetch(uri);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(blob);
  });
}

function formatReadableMath(text: string): string {
  return text
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\cdot/g, '·')
    .replace(/\\pm/g, '±')
    .replace(/\\neq/g, '≠')
    .replace(/\\leq/g, '≤')
    .replace(/\\geq/g, '≥')
    .replace(/\\approx/g, '≈')
    .replace(/\\infty/g, '∞')
    .replace(/\\pi/g, 'π')
    .replace(/\\theta/g, 'θ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\^2\b/g, '²')
    .replace(/\^3\b/g, '³')
    .replace(/\\([()[\]])/g, '')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$\n]*[×÷±≠≤≥≈√π^=_+\-*/][^$\n]*)\$/g, '$1')
    .replace(/[ \t]{2,}/g, ' ');
}

function TypingDotsBubble({ dotColor }: { dotColor: string }) {
  const [dot1] = useState(() => new Animated.Value(0.3));
  const [dot2] = useState(() => new Animated.Value(0.3));
  const [dot3] = useState(() => new Animated.Value(0.3));

  useEffect(() => {
    const createPulse = (anim: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0.3,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.delay(Math.max(0, 480 - delay)),
        ])
      );

    const a1 = createPulse(dot1, 0);
    const a2 = createPulse(dot2, 160);
    const a3 = createPulse(dot3, 320);
    a1.start();
    a2.start();
    a3.start();

    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [dot1, dot2, dot3]);

  return (
    <View style={[styles.messageRow, styles.messageRowAssistant, styles.typingRow]}>
      <Image
        source={AISA_LOGO}
        style={styles.typingLogo}
        resizeMode="contain"
        accessibilityLabel="AISA thinking"
      />
      <View style={styles.typingBubble}>
        {[dot1, dot2, dot3].map((anim, idx) => (
          <Animated.View
            key={`typing-dot-${idx}`}
            style={[
              styles.typingDot,
              {
                backgroundColor: dotColor,
                opacity: anim,
                transform: [
                  {
                    scale: anim.interpolate({
                      inputRange: [0.3, 1],
                      outputRange: [0.85, 1.18],
                    }),
                  },
                ],
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

let pendingGuestSessionIdValue: string | null = null;

function getPendingGuestSessionId(): string | null {
  return pendingGuestSessionIdValue;
}

function setPendingGuestSessionId(sid: string | null): void {
  pendingGuestSessionIdValue = sid;
}

function nextClientTimestamp(): number {
  return Date.now();
}

/**
 * Main AI Mall Chat screen wired to live /api/chat sessions, messages,
 * rename/delete controls, and multimodal hooks.
 */
let inFlightMobileChat: Promise<void> | null = null;

export default function ChatScreen() {
  const { width } = useWindowDimensions();
  const { user, isAuthenticated, isBootstrapping, updateLocalUser } = useAuth();
  const { colors } = useTheme();
  const { language, languageCode, voicePref, setVoicePref, t } = useLanguage();
  const params = useLocalSearchParams<{
    initialPrompt?: string;
    sessionId?: string;
    newChat?: string;
    shareId?: string;
  }>();

  const [inputText, setInputText] = useState('');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [sessionsModalVisible, setSessionsModalVisible] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ChatSession | null>(null);
  const [renameText, setRenameText] = useState('');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [attachment, setAttachment] = useState<AttachedItem | null>(null);
  const [sending, setSending] = useState(Boolean(inFlightMobileChat));

  useEffect(() => {
    if (!inFlightMobileChat) return;
    let cancelled = false;
    inFlightMobileChat.finally(() => {
      if (!cancelled) {
        setSending(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<
    Record<string, 'thumbs_up' | 'thumbs_down'>
  >({});
  const [versionsModalState, setVersionsModalState] = useState<{
    versions: ChatBranchVersion[];
    prefixMessages: ChatMessage[];
    selectedIndex: number;
  } | null>(null);
  const [loginPromptAction, setLoginPromptAction] = useState<string | null>(null);
  const [uploadModalVisible, setUploadModalVisible] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [pendingShareGateId, setPendingShareGateId] = useState<string | null>(null);
  const [openingSharedChat, setOpeningSharedChat] = useState(false);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const ttsPlayer = useAudioPlayer(null);
  const ttsStatus = useAudioPlayerStatus(ttsPlayer);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [synthesizingMessageId, setSynthesizingMessageId] = useState<string | null>(null);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const ttsSessionSeqRef = useRef(0);
  const webTtsAudioRef = useRef<HTMLAudioElement | null>(null);
  const isRecordingRef = useRef(false);
  const voiceSessionSeqRef = useRef(0);
  const voicePrefixRef = useRef('');
  const committedTranscriptRef = useRef('');
  const latestWindowTranscriptRef = useRef('');
  const pcmChunksRef = useRef<Uint8Array[]>([]);
  const pcmBytesCountRef = useRef(0);
  const lastTranscribedBytesRef = useRef(0);
  const hasSpeechInWindowRef = useRef(false);
  const hasSpeechInSessionRef = useRef(false);
  const silentChunksRef = useRef(0);
  const autoStoppingVoiceRef = useRef(false);
  const liveTranscribeInFlightRef = useRef(false);
  const liveTranscribeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const runLiveTranscriptionPassRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const finishAudioStreamVoiceRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const webRecognitionRef = useRef<WebSpeechRecognitionInstance | null>(null);
  const usingNativeSpeechRef = useRef(false);
  const usingAudioRecorderFallbackRef = useRef(false);
  const [voiceLevelAnim] = useState(() => new Animated.Value(0));
  const streamMetaRef = useRef({ sampleRate: 16000, channels: 1 });
  const { stream: audioStream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: 'int16',
    onBuffer: (buffer) => {
      if (!isRecordingRef.current) return;
      if (!buffer.data || buffer.data.byteLength === 0) return;
      const sampleRate = buffer.sampleRate || 16000;
      const channels = buffer.channels || 1;
      streamMetaRef.current = { sampleRate, channels };
      const chunkCopy = new Uint8Array(buffer.data).slice();
      const hasSpeech = hasSpeechEnergy(buffer.data);

      const level = getSpeechNormalizedLevel(buffer.data);
      Animated.timing(voiceLevelAnim, {
        toValue: level,
        duration: 85,
        useNativeDriver: false,
      }).start();

      if (hasSpeech) {
        pcmChunksRef.current.push(chunkCopy);
        pcmBytesCountRef.current += chunkCopy.byteLength;
        hasSpeechInWindowRef.current = true;
        hasSpeechInSessionRef.current = true;
        silentChunksRef.current = 0;
      } else {
        silentChunksRef.current += 1;
        if (!hasSpeechInSessionRef.current) {
          // Keep only a short ~200ms pre-roll before user starts speaking so STT never receives long leading silence
          pcmChunksRef.current.push(chunkCopy);
          if (pcmChunksRef.current.length > 2) {
            pcmChunksRef.current.shift();
          }
          pcmBytesCountRef.current = pcmChunksRef.current.reduce(
            (sum, item) => sum + item.byteLength,
            0
          );
        } else {
          pcmChunksRef.current.push(chunkCopy);
          pcmBytesCountRef.current += chunkCopy.byteLength;
        }
      }

      // Google-style end-of-speech auto-stop after ~1.4s of silence following speech,
      // or ~6s of initial silence when the user hasn't spoken yet.
      if (!autoStoppingVoiceRef.current) {
        const shouldAutoStop =
          (hasSpeechInSessionRef.current && silentChunksRef.current >= 14) ||
          (!hasSpeechInSessionRef.current && silentChunksRef.current >= 60);
        if (shouldAutoStop) {
          autoStoppingVoiceRef.current = true;
          void finishAudioStreamVoiceRef.current();
          return;
        }
      }

      const minDeltaBytes = Math.floor(sampleRate * channels * 2 * 1.2);
      if (
        !liveTranscribeInFlightRef.current &&
        hasSpeechInWindowRef.current &&
        pcmBytesCountRef.current - lastTranscribedBytesRef.current >= minDeltaBytes
      ) {
        void runLiveTranscriptionPassRef.current();
      }
    },
  });
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const lastLoadedSessionRef = useRef<string | null>(null);
  const lastNewChatRef = useRef<string | null>(null);
  const accountKey =
    isAuthenticated && user
      ? `auth:${String(user.id || user._id || user.email || 'user').trim().toLowerCase()}`
      : 'guest';
  const prevAccountKeyRef = useRef<string>(accountKey);
  const activeAccountKeyRef = useRef<string>(accountKey);
  useEffect(() => {
    activeAccountKeyRef.current = accountKey;
  }, [accountKey]);

  const isCompact = width < 360;
  const maxContentWidth = Math.min(width - 32, 520);

  const stopTtsPlayback = useCallback(() => {
    ttsSessionSeqRef.current += 1;
    setSpeakingMessageId(null);
    setSynthesizingMessageId(null);
    try {
      ttsPlayer.pause();
    } catch {
      // Ignore player pause errors
    }
    if (webTtsAudioRef.current) {
      try {
        webTtsAudioRef.current.pause();
        webTtsAudioRef.current = null;
      } catch {
        // Ignore
      }
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    const speech = getSpeechModule();
    if (speech) {
      void speech.stop().catch(() => {});
    }
  }, [ttsPlayer]);

  useEffect(() => {
    if (!params.initialPrompt) return;
    const promptVal = params.initialPrompt;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) setInputText(promptVal);
    });
    return () => {
      cancelled = true;
    };
  }, [params.initialPrompt]);

  useEffect(() => {
    if (!params.newChat || params.newChat === lastNewChatRef.current) return;
    lastNewChatRef.current = params.newChat;
    lastLoadedSessionRef.current = null;
    stopTtsPlayback();
    setActiveSessionId(null);
    setMessages([]);
    setInputText('');
    setAttachment(null);
    setEditingMessageId(null);
    setFeedbackMap({});
    setVersionsModalState(null);
    setCopiedMessageId(null);
  }, [params.newChat]);

  useEffect(() => {
    const sid = params.sessionId?.trim();
    if (!sid || !isAuthenticated || !user || sid === lastLoadedSessionRef.current) return;
    const reqAccountKey = accountKey;
    lastLoadedSessionRef.current = sid;
    stopTtsPlayback();
    (async () => {
      try {
        const res = await getChatSessionMessages(sid);
        if (activeAccountKeyRef.current !== reqAccountKey) return;
        setActiveSessionId(res.sessionId);
        setMessages(
          res.messages.map((m, idx) => ({
            id: m._id || m.id || `msg-${idx}-${Date.now()}`,
            backendId: m._id || m.id,
            role: m.role,
            text: m.content || m.text || m.message || '',
          }))
        );
      } catch {
        // Ignore if session cannot be loaded
      }
    })();
  }, [accountKey, isAuthenticated, params.sessionId, user]);

  const loadSessions = useCallback(async () => {
    if (!isAuthenticated) {
      setSessions([]);
      return;
    }
    const reqAccountKey = activeAccountKeyRef.current;
    try {
      setLoadingSessions(true);
      const list = await getChatSessions();
      if (activeAccountKeyRef.current !== reqAccountKey) return;
      setSessions(list);
    } catch {
      // Non-blocking session list refresh
    } finally {
      setLoadingSessions(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      void loadSessions();
      if (isAuthenticated && getPendingGuestSessionId()) {
        const sid = getPendingGuestSessionId()!;
        setPendingGuestSessionId(null);
        setActiveSessionId(sid);
        getChatSessionMessages(sid)
          .then((data) => {
            if (cancelled) return;
            setMessages(
              data.messages.map((m, idx) => ({
                id: m._id || m.id || `m_${idx}_${nextClientTimestamp()}`,
                backendId: m._id || m.id,
                role: m.role === 'user' ? 'user' : 'assistant',
                text: m.content || m.text || m.message || '',
              }))
            );
          })
          .catch(() => {});
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadSessions, accountKey, isAuthenticated]);

  const stopLiveVoiceCapture = useCallback(() => {
    voiceSessionSeqRef.current += 1;
    if (liveTranscribeTimerRef.current) {
      clearInterval(liveTranscribeTimerRef.current);
      liveTranscribeTimerRef.current = null;
    }
    if (usingNativeSpeechRef.current) {
      usingNativeSpeechRef.current = false;
      const speechMod = getSpeechRecognitionModule();
      if (speechMod) {
        try {
          speechMod.stop();
        } catch {
          // Ignore stop errors
        }
      }
    }
    if (webRecognitionRef.current) {
      try {
        webRecognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      webRecognitionRef.current = null;
    }
    if (Platform.OS !== 'web' && isRecordingRef.current) {
      try {
        audioStream.stop();
      } catch {
        // Ignore stream stop errors
      }
    }
    voiceLevelAnim.setValue(0);
    isRecordingRef.current = false;
    setIsRecording(false);
  }, [audioStream, voiceLevelAnim]);

  useEffect(() => {
    if (prevAccountKeyRef.current === accountKey) return;
    prevAccountKeyRef.current = accountKey;
    stopLiveVoiceCapture();
    stopTtsPlayback();
    lastLoadedSessionRef.current = null;
    lastNewChatRef.current = null;
    setActiveSessionId(null);
    setMessages([]);
    setSessions([]);
    setInputText('');
    setAttachment(null);
    setEditingMessageId(null);
    setFeedbackMap({});
    setVersionsModalState(null);
    setCopiedMessageId(null);
    setLoginPromptAction(null);
    setSending(false);
    if (params.sessionId || params.initialPrompt || params.newChat) {
      router.setParams({
        sessionId: undefined,
        initialPrompt: undefined,
        newChat: undefined,
      });
    }
  }, [accountKey, params.initialPrompt, params.newChat, params.sessionId, stopLiveVoiceCapture]);

  useEffect(() => {
    if (isBootstrapping) return;
    let active = true;

    (async () => {
      const incomingShare =
        params.shareId?.trim() || (await getStoredPendingShareId());
      if (!active || !incomingShare) return;

      if (!isAuthenticated) {
        await setStoredPendingShareId(incomingShare);
        if (active) {
          setPendingShareGateId(incomingShare);
        }
        return;
      }

      const reqAccountKey = activeAccountKeyRef.current;
      setPendingShareGateId(null);
      await setStoredPendingShareId(null);
      if (params.shareId) {
        router.setParams({ shareId: undefined });
      }
      stopTtsPlayback();
      setOpeningSharedChat(true);

      try {
        const res = await continueSharedChatSession(incomingShare);
        if (!active || activeAccountKeyRef.current !== reqAccountKey) return;
        setActiveSessionId(res.sessionId);
        lastLoadedSessionRef.current = res.sessionId;
        setMessages(
          res.messages.map((m, idx) => ({
            id: m._id || m.id || `shared-${idx}-${Date.now()}`,
            backendId: m._id || m.id,
            role:
              String(m.role) === 'assistant' || String(m.role) === 'model'
                ? 'assistant'
                : 'user',
            text: m.content || m.text || m.message || '',
          }))
        );
        void loadSessions();
      } catch (err) {
        if (!active) return;
        const msg =
          err instanceof Error ? err.message : t('sharedChatLoadFailMsg');
        Alert.alert(t('sharedChatErrorTitle'), msg);
      } finally {
        if (active) {
          setOpeningSharedChat(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [
    accountKey,
    isAuthenticated,
    isBootstrapping,
    loadSessions,
    params.shareId,
    stopTtsPlayback,
    t,
  ]);

  useEffect(() => {
    const speechMod = getSpeechRecognitionModule();
    if (!speechMod) return;

    const resultSub = speechMod.addListener('result', (event) => {
      if (!usingNativeSpeechRef.current) return;
      const transcript = event.results?.[0]?.transcript || '';
      if (transcript) {
        setInputText(
          composeVoiceTranscript(voicePrefixRef.current, '', transcript)
        );
      }
    });

    const volumeSub = speechMod.addListener('volumechange', (event) => {
      if (!usingNativeSpeechRef.current) return;
      // Native volume ranges roughly -2..10; normalize to 0..1
      const normalized = Math.min(1, Math.max(0, (event.value + 1) / 10));
      Animated.timing(voiceLevelAnim, {
        toValue: normalized,
        duration: 85,
        useNativeDriver: false,
      }).start();
    });

    const endSub = speechMod.addListener('end', () => {
      if (!usingNativeSpeechRef.current) return;
      usingNativeSpeechRef.current = false;
      isRecordingRef.current = false;
      voiceLevelAnim.setValue(0);
      setIsRecording(false);
    });

    const errorSub = speechMod.addListener('error', (event) => {
      if (!usingNativeSpeechRef.current) return;
      usingNativeSpeechRef.current = false;
      isRecordingRef.current = false;
      voiceLevelAnim.setValue(0);
      setIsRecording(false);
      if (event.error !== 'aborted' && event.error !== 'no-speech') {
        Alert.alert(
          'Voice Input Error',
          event.message || 'Speech recognition failed. Please try again.'
        );
      }
    });

    return () => {
      resultSub.remove();
      volumeSub.remove();
      endSub.remove();
      errorSub.remove();
    };
  }, [voiceLevelAnim]);

  useFocusEffect(
    useCallback(() => {
      if (isAuthenticated) {
        void getNotifications()
          .then((list) => {
            const unread = list.filter((n) => !(n.read ?? n.isRead)).length;
            setUnreadNotificationsCount(unread);
          })
          .catch(() => {});
      } else {
        setUnreadNotificationsCount(0);
      }
      return () => {
        stopTtsPlayback();
      };
    }, [isAuthenticated, stopTtsPlayback])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        stopTtsPlayback();
      }
    });
    return () => {
      sub.remove();
    };
  }, [stopTtsPlayback]);

  useEffect(() => {
    return () => {
      stopLiveVoiceCapture();
      stopTtsPlayback();
      if (copyResetTimerRef.current) {
        clearTimeout(copyResetTimerRef.current);
      }
    };
  }, [stopLiveVoiceCapture, stopTtsPlayback]);

  const handleOpenSession = async (session: ChatSession) => {
    const sid = session.sessionId || session._id || session.id;
    if (!sid) return;
    stopTtsPlayback();
    try {
      setLoadingSessions(true);
      const res = await getChatSessionMessages(sid);
      setActiveSessionId(res.sessionId);
      setMessages(
        res.messages.map((m, idx) => ({
          id: m._id || m.id || `msg-${idx}-${Date.now()}`,
          backendId: m._id || m.id,
          role: m.role,
          text: m.content || m.text || m.message || '',
        }))
      );
      setSessionsModalVisible(false);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load chat session.';
      Alert.alert('Session Error', msg);
    } finally {
      setLoadingSessions(false);
    }
  };

  const handleDeleteSession = async (sid: string) => {
    try {
      await deleteChatSession(sid);
      setSessions((prev) =>
        prev.filter((s) => (s.sessionId || s._id || s.id) !== sid)
      );
      if (activeSessionId === sid) {
        stopTtsPlayback();
        setActiveSessionId(null);
        setMessages([]);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to delete session.';
      Alert.alert('Delete Error', msg);
    }
  };

  const handleConfirmRename = async () => {
    if (!renameTarget || !renameText.trim()) return;
    const sid = renameTarget.sessionId || renameTarget._id || renameTarget.id;
    if (!sid) return;
    try {
      await renameChatSession(sid, renameText.trim());
      setSessions((prev) =>
        prev.map((s) =>
          (s.sessionId || s._id || s.id) === sid
            ? { ...s, title: renameText.trim() }
            : s
        )
      );
      setRenameTarget(null);
      setRenameText('');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to rename session.';
      Alert.alert('Rename Error', msg);
    }
  };

  const handleDeleteSingleMessage = (msg: ChatMessage) => {
    if (!activeSessionId || !msg.backendId) return;
    Alert.alert(t('deleteMessageTitle'), t('deleteMessageMsg'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('deleteLabel'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteChatMessage(activeSessionId, msg.backendId!);
            setMessages((prev) => prev.filter((item) => item.id !== msg.id));
          } catch (err) {
            const errMsg =
              err instanceof Error ? err.message : 'Unable to delete message.';
            Alert.alert('Error', errMsg);
          }
        },
      },
    ]);
  };

  useEffect(() => {
    if (!ttsStatus.didJustFinish) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) setSpeakingMessageId(null);
    });
    return () => {
      cancelled = true;
    };
  }, [ttsStatus.didJustFinish]);

  const handleSpeakMessage = async (msg: ChatMessage) => {
    if (!msg.text.trim()) return;
    if (speakingMessageId === msg.id) {
      stopTtsPlayback();
      return;
    }
    stopTtsPlayback();
    const ttsSeq = ttsSessionSeqRef.current;
    try {
      const parsedForSpeech = parseClarifyingMessage(msg.text, languageCode);
      const cleanText = parsedForSpeech.spokenText.slice(0, 2400).trim();

      setSynthesizingMessageId(msg.id);
      try {
        const selectedVoice = getNeuralVoiceById(
          voicePref.voiceId || String(user?.personalizations?.voiceId || '')
        );
        const dataUri = await voiceApi.synthesizeSpeechDataUri(
          cleanText,
          language.ttsLocale,
          {
            voiceId: selectedVoice.id,
            rate: voicePref.rate || 1.0,
            pitch: voicePref.pitch || 1.0,
          }
        );
        if (ttsSessionSeqRef.current !== ttsSeq) return;
        setSynthesizingMessageId(null);
        setSpeakingMessageId(msg.id);

        if (Platform.OS === 'web' && typeof Audio !== 'undefined') {
          const audio = new Audio(dataUri);
          webTtsAudioRef.current = audio;
          audio.onended = () => setSpeakingMessageId(null);
          audio.onerror = () => setSpeakingMessageId(null);
          await audio.play();
          telemetry.trackVoiceTurn({ mode: 'tts', language: language.code });
          return;
        }

        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
        if (ttsSessionSeqRef.current !== ttsSeq) return;
        ttsPlayer.replace({ uri: dataUri });
        ttsPlayer.play();
        telemetry.trackVoiceTurn({ mode: 'tts', language: language.code });
        return;
      } catch (serverTtsErr) {
        if (ttsSessionSeqRef.current !== ttsSeq) return;
        setSynthesizingMessageId(null);
        const fallbackClean = cleanText
          .replace(/[#*_`~>]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        const speech = getSpeechModule();
        if (speech) {
          setSpeakingMessageId(msg.id);
          if (Platform.OS !== 'web') {
            await setAudioModeAsync({
              allowsRecording: false,
              playsInSilentMode: true,
            }).catch(() => {});
            if (ttsSessionSeqRef.current !== ttsSeq) return;
          }
          await speech.stop().catch(() => {});
          if (ttsSessionSeqRef.current !== ttsSeq) return;
          speech.speak(fallbackClean, {
            language: language.sttLocale || language.ttsLocale,
            rate: voicePref.rate || 1.0,
            pitch: voicePref.pitch || 1.0,
            ...(voicePref.voiceId ? { voice: voicePref.voiceId } : {}),
            onDone: () => setSpeakingMessageId((prev) => (prev === msg.id ? null : prev)),
            onStopped: () => setSpeakingMessageId((prev) => (prev === msg.id ? null : prev)),
            onError: () => setSpeakingMessageId((prev) => (prev === msg.id ? null : prev)),
          });
          return;
        }

        if (
          Platform.OS === 'web' &&
          typeof window !== 'undefined' &&
          'speechSynthesis' in window &&
          typeof SpeechSynthesisUtterance !== 'undefined'
        ) {
          setSpeakingMessageId(msg.id);
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(fallbackClean);
          utterance.lang = language.sttLocale || language.ttsLocale;
          utterance.rate = voicePref.rate || 1.0;
          utterance.pitch = voicePref.pitch || 1.0;
          if (voicePref.voiceId) {
            const matchedWebVoice = window.speechSynthesis
              .getVoices()
              .find((v) => v.voiceURI === voicePref.voiceId || v.name === voicePref.voiceId);
            if (matchedWebVoice) {
              utterance.voice = matchedWebVoice;
            }
          }
          utterance.onend = () => setSpeakingMessageId(null);
          utterance.onerror = () => setSpeakingMessageId(null);
          window.speechSynthesis.speak(utterance);
          return;
        }
        throw serverTtsErr;
      }
    } catch (err) {
      if (ttsSessionSeqRef.current !== ttsSeq) return;
      stopTtsPlayback();
      const errMsg = err instanceof Error ? err.message : 'Unable to play voice audio.';
      const friendly =
        errMsg.includes('HTTP 500') || errMsg.includes('HTTP 503')
          ? `Free on-device voice playback (expo-speech) requires rebuilding the Android APK once via GitHub Actions.`
          : errMsg;
      Alert.alert(t('listen'), friendly);
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    if (!msg.text) return;
    try {
      const textToCopy =
        msg.role === 'assistant'
          ? parseClarifyingMessage(msg.text, languageCode).copyText
          : msg.text;
      await copyTextToClipboard(textToCopy);
      setCopiedMessageId(msg.id);
      if (copyResetTimerRef.current) {
        clearTimeout(copyResetTimerRef.current);
      }
      copyResetTimerRef.current = setTimeout(() => {
        setCopiedMessageId((prev) => (prev === msg.id ? null : prev));
      }, 1800);
    } catch {
      Alert.alert('Copy Error', 'Unable to copy text to clipboard.');
    }
  };

  const handleEditMessage = (msg: ChatMessage) => {
    if (!requireLoginPrompt('edit your message')) return;
    if (editingMessageId === msg.id) {
      setEditingMessageId(null);
      setInputText('');
      return;
    }
    setEditingMessageId(msg.id);
    setInputText(msg.text);
    setTimeout(() => {
      chatInputRef.current?.focus();
    }, 60);
  };

  const handleOpenVersionsModal = (msg: ChatMessage) => {
    const versions = msg.versions;
    if (!versions || versions.length === 0) return;
    const msgIdx = messages.findIndex((m) => m.id === msg.id);
    const currentBranch = msgIdx >= 0 ? messages.slice(msgIdx) : [msg];
    const allVersions: ChatBranchVersion[] = [
      ...versions,
      {
        id: msg.id,
        branchMessages: currentBranch.map((m, idx) =>
          idx === 0 ? { ...m, versions: undefined } : m
        ),
        createdAt: Date.now(),
      },
    ];
    setVersionsModalState({
      versions: allVersions,
      prefixMessages: msgIdx > 0 ? messages.slice(0, msgIdx) : [],
      selectedIndex: 0,
    });
  };

  const handleBranchInNewChat = () => {
    if (!versionsModalState) return;
    const selected = versionsModalState.versions[versionsModalState.selectedIndex];
    if (!selected) return;
    const cleanBranch = selected.branchMessages.map((m) => ({
      ...m,
      backendId: undefined,
      versions: undefined,
    }));
    const cleanPrefix = versionsModalState.prefixMessages.map((m) => ({
      ...m,
      backendId: undefined,
      versions: undefined,
    }));
    setActiveSessionId(null);
    setEditingMessageId(null);
    setInputText('');
    setAttachment(null);
    setMessages([...cleanPrefix, ...cleanBranch]);
    setVersionsModalState(null);
  };

  const handleShareMessage = async (msg: ChatMessage) => {
    if (!msg.text) return;
    try {
      const textToShare =
        msg.role === 'assistant'
          ? parseClarifyingMessage(msg.text, languageCode).copyText
          : msg.text;
      await Share.share({ message: textToShare });
    } catch {
      // Ignore canceled or unavailable share actions
    }
  };

  const handleShareConversation = async () => {
    if (messages.length === 0) return;
    const activeSession = sessions.find(
      (s) => (s.sessionId || s._id || s.id) === activeSessionId
    );
    const title =
      activeSession?.title?.trim() ||
      messages.find((m) => m.role === 'user')?.text.trim().slice(0, 48) ||
      'AISA™ Chat';
    const sid =
      activeSessionId ||
      `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let shareUrl = `${API_BASE_URL}/chat/shared/${encodeURIComponent(sid)}`;
    try {
      const res = await shareChatSession(
        sid,
        messages.map((m) => ({ role: m.role, content: m.text })),
        title
      );
      if (!activeSessionId) {
        setActiveSessionId(sid);
      }
      if (res.shareUrl) {
        shareUrl = res.shareUrl;
      }
    } catch {
      // Fallback to direct session share URL if share endpoint is unreachable
    }

    try {
      await Share.share(
        Platform.OS === 'ios'
          ? { title, url: shareUrl }
          : { title, message: shareUrl }
      );
    } catch {
      // Ignore canceled or unavailable share actions
    }
  };

  const handleFeedbackMessage = (
    msg: ChatMessage,
    type: 'thumbs_up' | 'thumbs_down'
  ) => {
    const isSame = feedbackMap[msg.id] === type;
    setFeedbackMap((prev) => {
      const next = { ...prev };
      if (isSame) {
        delete next[msg.id];
      } else {
        next[msg.id] = type;
      }
      return next;
    });
    if (!isSame) {
      const msgIndex = messages.findIndex((m) => m.id === msg.id);
      let precedingPrompt = '';
      for (let i = msgIndex - 1; i >= 0; i -= 1) {
        if (messages[i]?.role === 'user' && messages[i]?.text) {
          precedingPrompt = messages[i].text;
          break;
        }
      }
      void submitMessageFeedback({
        sessionId: activeSessionId || 'chat-local',
        messageId: msg.backendId || msg.id,
        type,
        prompt: precedingPrompt || undefined,
        responseText: msg.text || undefined,
        userName: user?.name || undefined,
        userEmail: user?.email || undefined,
      }).catch((err) => {
        console.warn('[Feedback] Failed to send feedback:', err);
      });
    }
  };

  const requireLoginPrompt = (actionLabel: string): boolean => {
    if (isAuthenticated) return true;
    setLoginPromptAction(actionLabel);
    return false;
  };

  const sendMessage = async (overrideText?: string) => {
    // Guests are allowed up to 4 free chats (enforced by backend)
    stopTtsPlayback();
    if (isRecordingRef.current) {
      stopLiveVoiceCapture();
      if (usingAudioRecorderFallbackRef.current) {
        usingAudioRecorderFallbackRef.current = false;
        void audioRecorder.stop().catch(() => {});
      }
    }
    const rawText = (overrideText ?? inputText).trim();
    const currentAttachment = overrideText ? null : attachment;
    if ((!rawText && !currentAttachment) || sending) return;

    const effectivePrompt =
      rawText ||
      (currentAttachment?.kind === 'image'
        ? 'Please analyze this photo and answer clearly based on what is shown.'
        : `Please analyze this document (${currentAttachment?.name}) and summarize or answer based on its contents.`);

    const now = nextClientTimestamp();
    const userMsg: ChatMessage = {
      id: `user-${now}`,
      role: 'user',
      text: rawText || (currentAttachment?.kind === 'image' ? 'Analyze this photo' : `Analyze ${currentAttachment?.name}`),
      attachment: currentAttachment
        ? {
            kind: currentAttachment.kind,
            name: currentAttachment.name,
            uri: currentAttachment.uri,
          }
        : undefined,
    };

    const editIdx =
      !overrideText && editingMessageId
        ? messages.findIndex((m) => m.id === editingMessageId)
        : -1;

    if (editIdx >= 0) {
      const replacedBranch = messages.slice(editIdx);
      const editedSource = replacedBranch[0];
      const priorVersions = editedSource?.versions ?? [];
      const snapshot: ChatBranchVersion = {
        id: editedSource?.id || `ver-${now}`,
        branchMessages: replacedBranch.map((m, idx) =>
          idx === 0 ? { ...m, versions: undefined } : m
        ),
        createdAt: now,
      };
      userMsg.versions = [...priorVersions, snapshot];
    }

    const baseMessages = editIdx >= 0 ? messages.slice(0, editIdx) : messages;

    const history = baseMessages
      .slice(-24)
      .map((m) => ({ role: m.role, content: m.text }));
    setMessages([...baseMessages, userMsg]);
    if (!overrideText) {
      setInputText('');
      setAttachment(null);
      if (editingMessageId) {
        setEditingMessageId(null);
      }
    }
    setSending(true);
    const reqAccountKey = accountKey;

    try {
      const res = await sendChatMessage({
        content: effectivePrompt,
        displayContent: effectivePrompt,
        message: effectivePrompt,
        sessionId: activeSessionId,
        history,
        language: language.name,
        systemInstruction: buildClarifyingSystemInstruction(
          language,
          Boolean(currentAttachment)
        ),
        ...(currentAttachment?.kind === 'image'
          ? {
              image: [
                {
                  mimeType: currentAttachment.mimeType,
                  base64Data: currentAttachment.base64Data,
                },
              ],
            }
          : {}),
        ...(currentAttachment?.kind === 'document'
          ? {
              document: [
                {
                  name: currentAttachment.name,
                  mimeType: currentAttachment.mimeType,
                  base64Data: currentAttachment.base64Data,
                },
              ],
            }
          : {}),
      });
      if (activeAccountKeyRef.current !== reqAccountKey) return;
      if (res.sessionId && res.sessionId !== activeSessionId) {
        setActiveSessionId(res.sessionId);
        void loadSessions();
      }
      if (
        isAuthenticated &&
        user?.personalizations?.onboardingCompleted !== true &&
        user?.personalizations?.onboardingSnoozed
      ) {
        const nextCount = Number(user.personalizations.chatsSinceOnboardingSkip || 0) + 1;
        updateLocalUser({
          personalizations: {
            ...user.personalizations,
            chatsSinceOnboardingSkip: nextCount,
          },
        });
      }
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === userMsg.id && res.userMessageId
            ? { ...m, backendId: res.userMessageId }
            : m
        ),
        {
          id: res.messageId || `ai-${Date.now() + 1}`,
          backendId: res.messageId,
          role: 'assistant',
          text: res.reply,
        },
      ]);
      telemetry.trackChatSent({
        hasImage: currentAttachment?.kind === 'image',
        hasDocument: currentAttachment?.kind === 'document',
        isGuest: !isAuthenticated,
        detectedMode:
          (res as { detectedMode?: string }).detectedMode ||
          (currentAttachment ? 'FILE_ANALYSIS' : 'NORMAL_CHAT'),
      });
    } catch (err) {
      if (activeAccountKeyRef.current !== reqAccountKey) return;
      const errText =
        err instanceof Error ? err.message : 'Unable to reach AI service.';
      if (!isAuthenticated && /GUEST_CHAT_LIMIT_REACHED|4 free|log in/i.test(errText)) {
        if (activeSessionId) setPendingGuestSessionId(activeSessionId);
        requireLoginPrompt('continue chatting with AISA™');
        return;
      }
      if (
        /FREE_CHAT_LIMIT_REACHED|DAILY_FUP_LIMIT_REACHED|FREE_MEDIA_LIMIT_REACHED|MONTHLY_UPLOAD_LIMIT_REACHED|VOICE_QUOTA_EXCEEDED|upgrade your plan|Upgrade to AISA/i.test(
          errText
        )
      ) {
        Alert.alert(
          'Plan Limit Reached',
          errText ||
            'You have reached your current plan limit. Upgrade to AISA™ Plus (₹99/mo) to continue.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Upgrade Plan', onPress: () => router.push('/plans') },
          ]
        );
        return;
      }
      addTelemetryBreadcrumb('chat:send_error');
      recordNonFatalError(err, 'chat.send');
      const isBgNetworkErr =
        /UnknownHostException|Unable to resolve host|Network request failed|fetch failed/i.test(
          errText
        );
      if (isBgNetworkErr) {
        if (AppState.currentState !== 'active') {
          await new Promise<void>((resolve) => {
            const sub = AppState.addEventListener('change', (state) => {
              if (state === 'active') {
                sub.remove();
                resolve();
              }
            });
          });
        }
        await new Promise((r) => setTimeout(r, 600));
        try {
          let targetId = activeSessionId;
          if (!targetId) {
            const list = await getChatSessions();
            if (list?.length) {
              targetId = list[0].sessionId || list[0]._id || list[0].id || null;
              if (targetId) setActiveSessionId(targetId);
            }
          }
          if (targetId) {
            for (let attempt = 0; attempt < 6; attempt++) {
              const latest = await getChatSessionMessages(targetId);
              const rawMsgs = latest?.messages || [];
              const lastMsg = rawMsgs[rawMsgs.length - 1];
              const lastRole = String(lastMsg?.role || '');
              if (rawMsgs.length > 0 && (lastRole === 'assistant' || lastRole === 'model')) {
                setMessages(
                  rawMsgs.map((m, idx) => ({
                    id: m._id || m.id || `msg-${idx}-${Date.now()}`,
                    backendId: m._id || m.id,
                    role: m.role === 'user' ? 'user' : 'assistant',
                    text: m.content || m.text || m.message || '',
                  }))
                );
                return;
              }
              await new Promise((r) => setTimeout(r, 2500));
            }
          }
        } catch {
          // Fall through to friendly message
        }
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-err-${Date.now() + 1}`,
          role: 'assistant',
          text: isBgNetworkErr
            ? 'Connection was interrupted while the app was in the background. Please try again.'
            : 'Something went wrong while generating a response. Please try again in a moment.',
        },
      ]);
    } finally {
      inFlightMobileChat = null;
      if (activeAccountKeyRef.current === reqAccountKey) {
        setSending(false);
      }
    }
  };

  const pickPhoto = async (source: 'camera' | 'gallery') => {
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permission Required', 'Camera permission is needed to take a photo.');
          return;
        }
      } else {
        const folderAllowed = await ensureDeviceFolderPermission();
        if (!folderAllowed) return;
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permission Required', 'Gallery permission is needed to choose a photo.');
          return;
        }
      }

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.75,
              base64: true,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.75,
              base64: true,
            });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const base64Data = asset.base64 || (await uriToBase64(asset.uri));
      setAttachment({
        kind: 'image',
        name: asset.fileName || 'Photo',
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        base64Data,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load photo.';
      Alert.alert('Photo Upload Error', msg);
    }
  };

  const pickDocument = async () => {
    const picker = getDocumentPickerModule();
    if (!picker) {
      Alert.alert(
        'Update Required',
        'Document picker requires the latest app build. Please rebuild/install the updated app.'
      );
      return;
    }
    const folderAllowed = await ensureDeviceFolderPermission();
    if (!folderAllowed) return;
    try {
      const result = await picker.getDocumentAsync({
        type: [
          'application/pdf',
          'text/*',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/json',
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const doc = result.assets[0];
      if (doc.size && doc.size > 10 * 1024 * 1024) {
        Alert.alert(t('fileTooLargeTitle'), t('fileTooLargeMsg'));
        return;
      }
      const base64Data = await uriToBase64(doc.uri);
      setAttachment({
        kind: 'document',
        name: doc.name || 'Document',
        uri: doc.uri,
        mimeType: doc.mimeType || 'application/pdf',
        base64Data,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read document.';
      Alert.alert('Document Upload Error', msg);
    }
  };

  const handleAttachment = () => {
    if (!requireLoginPrompt('upload files for analysis')) return;
    setUploadModalVisible(true);
  };

  const runLiveTranscriptionPass = useCallback(async () => {
    const sessionSeq = voiceSessionSeqRef.current;
    if (
      !isRecordingRef.current ||
      liveTranscribeInFlightRef.current ||
      !hasSpeechInWindowRef.current
    ) {
      return;
    }
    const { sampleRate, channels } = streamMetaRef.current;
    const bytesPerSecond = sampleRate * channels * 2;
    // Wait for >=1.8s of speech initially and >=1.2s per update so short clipped words do not trigger wrong-script STT hallucinations
    const minRequiredBytes =
      lastTranscribedBytesRef.current === 0
        ? Math.floor(bytesPerSecond * 1.8)
        : Math.floor(bytesPerSecond * 1.2);
    if (pcmBytesCountRef.current - lastTranscribedBytesRef.current < minRequiredBytes) {
      return;
    }

    const chunksSnapshot = pcmChunksRef.current.slice();
    const bytesSnapshot = pcmBytesCountRef.current;
    liveTranscribeInFlightRef.current = true;

    try {
      const wavDataUri = pcmInt16ToWavDataUri(chunksSnapshot, sampleRate, channels);
      const liveText = await voiceApi.transcribeAudioBase64(
        wavDataUri,
        'audio/wav',
        'voice_live.wav',
        language.whisperCode
      );

      if (sessionSeq !== voiceSessionSeqRef.current || !isRecordingRef.current) {
        return;
      }

      lastTranscribedBytesRef.current = bytesSnapshot;
      const hasUnexpectedArabicOrCjk =
        language.code !== 'ar' &&
        language.code !== 'zh' &&
        language.code !== 'ja' &&
        /[\u0600-\u06FF\u0750-\u077F\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/.test(
          liveText
        );
      if (liveText && !hasUnexpectedArabicOrCjk) {
        latestWindowTranscriptRef.current = liveText;
        setInputText(
          composeVoiceTranscript(
            voicePrefixRef.current,
            committedTranscriptRef.current,
            liveText
          )
        );

        const maxWindowBytes = bytesPerSecond * 25;
        if (bytesSnapshot >= maxWindowBytes) {
          committedTranscriptRef.current = [
            committedTranscriptRef.current,
            liveText,
          ]
            .filter(Boolean)
            .join(' ');
          latestWindowTranscriptRef.current = '';
          const remainingChunks = pcmChunksRef.current.slice(chunksSnapshot.length);
          pcmChunksRef.current = remainingChunks;
          pcmBytesCountRef.current = remainingChunks.reduce(
            (sum, chunk) => sum + chunk.byteLength,
            0
          );
          lastTranscribedBytesRef.current = 0;
          hasSpeechInWindowRef.current = remainingChunks.some((chunk) =>
            hasSpeechEnergy(chunk)
          );
        }
      }
    } catch {
      // Non-fatal during interim pass; final pass on stop will retry
    } finally {
      liveTranscribeInFlightRef.current = false;
      if (
        sessionSeq === voiceSessionSeqRef.current &&
        isRecordingRef.current &&
        hasSpeechInWindowRef.current &&
        pcmBytesCountRef.current - lastTranscribedBytesRef.current >= Math.floor(bytesPerSecond * 1.2)
      ) {
        void runLiveTranscriptionPassRef.current();
      }
    }
  }, [language.code, language.whisperCode]);

  useEffect(() => {
    runLiveTranscriptionPassRef.current = runLiveTranscriptionPass;
  }, [runLiveTranscriptionPass]);

  const finishAudioStreamVoice = useCallback(async () => {
    if (!isRecordingRef.current) return;

    const finalChunks = pcmChunksRef.current.slice();
    const finalBytes = pcmBytesCountRef.current;
    const hadSpeech = hasSpeechInWindowRef.current;
    const hadUntranscribedAudio =
      hadSpeech && finalBytes > lastTranscribedBytesRef.current && finalChunks.length > 0;
    const { sampleRate, channels } = streamMetaRef.current;

    stopLiveVoiceCapture();
    const stopSeq = voiceSessionSeqRef.current;

    if (!hadUntranscribedAudio) {
      if (!committedTranscriptRef.current && !latestWindowTranscriptRef.current) {
        Alert.alert(t('voiceInputTitle'), t('voiceNoSpeechMsg'));
      }
      return;
    }

    try {
      setTranscribing(true);
      const wavDataUri = pcmInt16ToWavDataUri(finalChunks, sampleRate, channels);
      const finalText = await voiceApi.transcribeAudioBase64(
        wavDataUri,
        'audio/wav',
        `voice_${Date.now()}.wav`,
        language.whisperCode
      );
      if (stopSeq !== voiceSessionSeqRef.current) return;
      const resolvedSegment = finalText || latestWindowTranscriptRef.current;
      if (resolvedSegment) {
        setInputText(
          composeVoiceTranscript(
            voicePrefixRef.current,
            committedTranscriptRef.current,
            resolvedSegment
          )
        );
      } else if (!committedTranscriptRef.current) {
        Alert.alert(t('voiceInputTitle'), t('voiceNoSpeechMsg'));
      }
    } catch (err) {
      if (!committedTranscriptRef.current && !latestWindowTranscriptRef.current) {
        const msg = err instanceof Error ? err.message : 'Voice transcription failed.';
        Alert.alert('Voice Input Error', msg);
      }
    } finally {
      setTranscribing(false);
    }
  }, [language.whisperCode, stopLiveVoiceCapture]);

  useEffect(() => {
    finishAudioStreamVoiceRef.current = finishAudioStreamVoice;
  }, [finishAudioStreamVoice]);

  const handleMic = async () => {
    if (!requireLoginPrompt('use voice input')) return;
    if (transcribing) return;

    if (isRecording) {
      if (usingNativeSpeechRef.current || (Platform.OS === 'web' && webRecognitionRef.current)) {
        stopLiveVoiceCapture();
        return;
      }

      if (usingAudioRecorderFallbackRef.current) {
        usingAudioRecorderFallbackRef.current = false;
        try {
          setIsRecording(false);
          isRecordingRef.current = false;
          setTranscribing(true);
          await audioRecorder.stop();
          const uri = audioRecorder.uri;
          if (!uri) {
            Alert.alert(t('voiceInputTitle'), t('voiceNoAudioMsg'));
            return;
          }
          const text = await voiceApi.transcribeAudio(uri, language.whisperCode);
          if (text) {
            setInputText((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
          } else {
            Alert.alert(t('voiceInputTitle'), t('voiceNoSpeechMsg'));
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Voice transcription failed.';
          Alert.alert('Voice Input Error', msg);
        } finally {
          setTranscribing(false);
        }
        return;
      }

      await finishAudioStreamVoice();
      return;
    }

    if (Platform.OS === 'web') {
      const win = globalThis as unknown as {
        SpeechRecognition?: new () => WebSpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => WebSpeechRecognitionInstance;
      };
      const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechCtor) {
        try {
          voicePrefixRef.current = inputText.trim();
          const recognition = new SpeechCtor();
          recognition.continuous = false;
          recognition.interimResults = true;
          recognition.lang = language.sttLocale || resolveDeviceLocale();
          recognition.onresult = (event) => {
            let transcript = '';
            for (let i = 0; i < event.results.length; i++) {
              const res = event.results[i];
              if (res?.[0]?.transcript) {
                transcript += res[0].transcript;
              }
            }
            setInputText(
              composeVoiceTranscript(voicePrefixRef.current, '', transcript)
            );
          };
          recognition.onerror = () => {
            stopLiveVoiceCapture();
          };
          recognition.onend = () => {
            if (isRecordingRef.current) {
              isRecordingRef.current = false;
              voiceLevelAnim.setValue(0);
              setIsRecording(false);
              webRecognitionRef.current = null;
            }
          };
          webRecognitionRef.current = recognition;
          isRecordingRef.current = true;
          setIsRecording(true);
          recognition.start();
          return;
        } catch {
          webRecognitionRef.current = null;
          isRecordingRef.current = false;
          setIsRecording(false);
        }
      }
    }

    // Prefer native Android/iOS speech recognition for clean real-time interim dictation without partial-clip STT script hallucinations; fall back to Whisper audio stream when unavailable.
    const speechMod = getSpeechRecognitionModule();
    if (
      Platform.OS !== 'web' &&
      speechMod &&
      speechMod.isRecognitionAvailable() &&
      language.code !== 'sa'
    ) {
      try {
        const perm = await speechMod.requestPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            'Microphone Permission',
            'Please allow microphone and speech recognition access in Settings to use voice input.'
          );
          return;
        }
        voicePrefixRef.current = inputText.trim();
        usingNativeSpeechRef.current = true;
        isRecordingRef.current = true;
        voiceLevelAnim.setValue(0.15);
        setIsRecording(true);
        speechMod.start({
          lang: language.sttLocale || resolveDeviceLocale(),
          interimResults: true,
          continuous: false,
          addsPunctuation: true,
          maxAlternatives: 1,
        });
        return;
      } catch {
        usingNativeSpeechRef.current = false;
        isRecordingRef.current = false;
        setIsRecording(false);
      }
    }

    // Whisper-backed live audio stream fallback
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Microphone Permission',
          'Please allow microphone access in Settings to use voice input.'
        );
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      if (Platform.OS === 'web') {
        usingAudioRecorderFallbackRef.current = true;
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
        isRecordingRef.current = true;
        setIsRecording(true);
        return;
      }

      usingAudioRecorderFallbackRef.current = false;
      voiceSessionSeqRef.current += 1;
      voicePrefixRef.current = inputText.trim();
      committedTranscriptRef.current = '';
      latestWindowTranscriptRef.current = '';
      pcmChunksRef.current = [];
      pcmBytesCountRef.current = 0;
      lastTranscribedBytesRef.current = 0;
      hasSpeechInWindowRef.current = false;
      hasSpeechInSessionRef.current = false;
      silentChunksRef.current = 0;
      autoStoppingVoiceRef.current = false;
      liveTranscribeInFlightRef.current = false;

      await audioStream.start();
      isRecordingRef.current = true;
      setIsRecording(true);
      liveTranscribeTimerRef.current = setInterval(() => {
        void runLiveTranscriptionPass();
      }, 750);
      return;
    } catch (streamErr) {
      stopLiveVoiceCapture();
      const msg = streamErr instanceof Error ? streamErr.message : 'Unable to start voice recording.';
      Alert.alert('Voice Input Error', msg);
    }
  };

  const canSend =
    (inputText.trim().length > 0 || Boolean(attachment)) && !sending;

  return (
    <LinearGradient
      colors={[colors.bgTop, colors.bgMid, colors.bgBottom]}
      locations={[0, 0.55, 1]}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <AppHeader
          userName={
            user?.name
              ? `${t('hiPrefix')} ${user.name.toUpperCase()}`
              : `${t('hiPrefix')} ${t('guest').toUpperCase()}`
          }
          onNotifications={() => router.push('/notifications')}
          unreadNotificationsCount={unreadNotificationsCount}
          onShareChat={
            messages.length > 0 ? () => void handleShareConversation() : undefined
          }
        />

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 28}
        >
          {messages.length === 0 ? (
            <ScrollView
              contentContainerStyle={styles.welcomeScroll}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
              <View
                style={[styles.welcomeContainer, { maxWidth: maxContentWidth }]}
              >
                <Image
                  source={AISA_LOGO}
                  style={{
                    width: isCompact ? 82 : 96,
                    height: isCompact ? 82 : 96,
                  }}
                  resizeMode="contain"
                  accessibilityLabel="AISA logo"
                />

                <View style={styles.welcomeBrandRow}>
                  <View style={styles.welcomeAisaWordmark}>
                    <Text
                      style={[
                        styles.welcomeTitle,
                        { color: colors.textDark },
                        isCompact && styles.welcomeTitleCompact,
                      ]}
                    >
                      AISA
                    </Text>
                    <Text
                      style={[
                        styles.welcomeTm,
                        { color: colors.textDark },
                      ]}
                    >
                      TM
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.welcomeTitle,
                      { color: colors.textDark },
                      isCompact && styles.welcomeTitleCompact,
                    ]}
                  >
                    Assistant
                  </Text>
                </View>

                <Text style={[styles.welcomeDesc, { color: colors.textMuted }]}>
                  {t('chatGreeting')}
                </Text>

                <View style={styles.suggestionsList}>
                  {SUGGESTION_ITEMS.map((item) => {
                    const label = t(item.key);
                    return (
                      <TouchableOpacity
                        key={item.key}
                        style={[
                          styles.suggestionPill,
                          {
                            backgroundColor: colors.suggestionBg,
                            borderColor: colors.suggestionBorder,
                          },
                        ]}
                        onPress={() => sendMessage(label)}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                      >
                        <Ionicons
                          name={item.icon}
                          size={16}
                          color={colors.primaryText}
                        />
                        <Text style={[styles.suggestionText, { color: colors.primaryText }]}>
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </ScrollView>
          ) : (
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.chatList}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              onContentSizeChange={() =>
                listRef.current?.scrollToEnd({ animated: true })
              }
              ListFooterComponent={
                sending ? (
                  <TypingDotsBubble dotColor={colors.primaryText} />
                ) : undefined
              }
              renderItem={({ item, index }) => {
                const isUser = item.role === 'user';
                const isCopied = copiedMessageId === item.id;
                const isEditing = editingMessageId === item.id;
                const isSpeaking = speakingMessageId === item.id;
                const isSynthesizing = synthesizingMessageId === item.id;
                const rating = feedbackMap[item.id];
                const parsedAssistant = !isUser
                  ? parseClarifyingMessage(item.text, languageCode)
                  : null;
                const isLatestAssistant = !isUser && index === messages.length - 1;
                const bubble = (
                  <View
                    style={
                      isUser
                        ? [styles.userBubble, { backgroundColor: colors.primary }]
                        : styles.assistantBubble
                    }
                  >
                    {item.attachment ? (
                      item.attachment.kind === 'image' ? (
                        <Image
                          source={{ uri: item.attachment.uri }}
                          style={styles.bubbleImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.bubbleDocBadge}>
                          <Ionicons name="document-text-outline" size={14} color="#FFFFFF" />
                          <Text style={styles.bubbleDocText} numberOfLines={1}>
                            {item.attachment.name}
                          </Text>
                        </View>
                      )
                    ) : null}
                    {isUser ? (
                      <Text style={[styles.messageText, styles.userMessageText]}>
                        {item.text}
                      </Text>
                    ) : (
                      <>
                        {(() => {
                          const { cleanText, suggestions } = parseFollowUpSuggestions(
                            parsedAssistant?.cleanText ?? item.text
                          );
                          return (
                            <>
                              <MarkdownMessage
                                text={cleanText}
                                colors={colors}
                                formatMath={formatReadableMath}
                              />
                              {suggestions.length > 0 && isLatestAssistant && !sending && (
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                                  {suggestions.map((sug) => (
                                    <TouchableOpacity
                                      key={sug}
                                      activeOpacity={0.8}
                                      onPress={() => void sendMessage(sug)}
                                      style={{
                                        borderWidth: 1,
                                        borderColor: colors.cardBorder,
                                        backgroundColor: colors.cardBg,
                                        borderRadius: 12,
                                        paddingHorizontal: 10,
                                        paddingVertical: 6,
                                      }}
                                    >
                                      <Text style={{ fontSize: 12, fontWeight: '500', color: colors.primaryText }}>
                                        {sug}
                                      </Text>
                                    </TouchableOpacity>
                                  ))}
                                </View>
                              )}
                            </>
                          );
                        })()}
                        {parsedAssistant && parsedAssistant.questions.length > 0 ? (
                          <ClarifyingQuestionsCard
                            questions={parsedAssistant.questions}
                            languageCode={languageCode}
                            isActive={isLatestAssistant}
                            disabled={sending}
                            onSubmitAnswers={(reply) => void sendMessage(reply)}
                            onSkip={(skipPrompt) => void sendMessage(skipPrompt)}
                          />
                        ) : null}
                      </>
                    )}
                  </View>
                );

                return (
                  <View
                    style={[
                      styles.messageWrapper,
                      isUser ? styles.messageWrapperUser : styles.messageWrapperAssistant,
                    ]}
                  >
                    <TouchableOpacity
                      activeOpacity={0.92}
                      onLongPress={() => handleDeleteSingleMessage(item)}
                      style={[
                        styles.messageRow,
                        isUser ? styles.messageRowUser : styles.messageRowAssistant,
                      ]}
                    >
                      {bubble}
                    </TouchableOpacity>

                    {isUser ? (
                      <View style={[styles.messageActionsRow, styles.messageActionsUser]}>
                        <TouchableOpacity
                          onPress={() => void handleCopyMessage(item)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={styles.msgActionBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Copy prompt"
                        >
                          <Ionicons
                            name={isCopied ? 'checkmark-outline' : 'copy-outline'}
                            size={15}
                            color={isCopied ? colors.primary : colors.textMuted}
                          />
                        </TouchableOpacity>
                        {item.versions && item.versions.length > 0 ? (
                          <TouchableOpacity
                            onPress={() => handleOpenVersionsModal(item)}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            style={styles.msgActionBtn}
                            accessibilityRole="button"
                            accessibilityLabel="View previous versions"
                          >
                            <MaterialCommunityIcons
                              name="history"
                              size={16}
                              color={colors.textMuted}
                            />
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity
                          onPress={() => handleEditMessage(item)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={styles.msgActionBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Edit prompt"
                        >
                          <Ionicons
                            name="create-outline"
                            size={15}
                            color={isEditing ? colors.primary : colors.textMuted}
                          />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={[styles.messageActionsRow, styles.messageActionsAssistant]}>
                        <TouchableOpacity
                          onPress={() => void handleCopyMessage(item)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={styles.msgActionBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Copy response"
                        >
                          <Ionicons
                            name={isCopied ? 'checkmark-outline' : 'copy-outline'}
                            size={15}
                            color={isCopied ? colors.primary : colors.textMuted}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => void handleSpeakMessage(item)}
                          disabled={isSynthesizing}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={styles.msgActionBtn}
                          accessibilityRole="button"
                          accessibilityLabel={isSpeaking ? t('stopAudio') : t('listen')}
                        >
                          {isSynthesizing ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                          ) : (
                            <Ionicons
                              name={isSpeaking ? 'stop-circle-outline' : 'volume-high-outline'}
                              size={16}
                              color={isSpeaking ? colors.primary : colors.textMuted}
                            />
                          )}
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => void handleShareMessage(item)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={styles.msgActionBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Share response"
                        >
                          <Ionicons
                            name="share-social-outline"
                            size={15}
                            color={colors.textMuted}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleFeedbackMessage(item, 'thumbs_up')}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={styles.msgActionBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Like response"
                        >
                          <Ionicons
                            name={rating === 'thumbs_up' ? 'thumbs-up' : 'thumbs-up-outline'}
                            size={15}
                            color={rating === 'thumbs_up' ? colors.primary : colors.textMuted}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleFeedbackMessage(item, 'thumbs_down')}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={styles.msgActionBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Dislike response"
                        >
                          <Ionicons
                            name={rating === 'thumbs_down' ? 'thumbs-down' : 'thumbs-down-outline'}
                            size={15}
                            color={rating === 'thumbs_down' ? '#EF4444' : colors.textMuted}
                          />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              }}
            />
          )}

          {/* Bottom Ask AISA Input Bar */}
          <View style={styles.inputWrapper}>
            {attachment ? (
              <View
                style={[
                  styles.attachPreviewBar,
                  {
                    backgroundColor: colors.cardBg,
                    borderColor: colors.cardBorder,
                  },
                ]}
              >
                {attachment.kind === 'image' ? (
                  <Image
                    source={{ uri: attachment.uri }}
                    style={styles.attachThumb}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={[styles.attachDocIcon, { backgroundColor: colors.pillBg }]}>
                    <Ionicons
                      name="document-text-outline"
                      size={18}
                      color={colors.primaryText}
                    />
                  </View>
                )}
                <View style={styles.flex}>
                  <Text
                    style={[styles.attachPreviewTitle, { color: colors.textDark }]}
                    numberOfLines={1}
                  >
                    {attachment.name}
                  </Text>
                  <Text style={[styles.attachPreviewSub, { color: colors.textMuted }]}>
                    {attachment.kind === 'image'
                      ? 'Photo ready to analyze'
                      : 'Document ready to analyze'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setAttachment(null)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Remove attachment"
                >
                  <Ionicons name="close-circle" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
            ) : null}
            <View
              style={[
                styles.inputBar,
                {
                  backgroundColor: colors.cardBg,
                  borderWidth: 1,
                  borderColor: colors.cardBorder,
                },
              ]}
            >
              <TouchableOpacity
                onPress={handleAttachment}
                style={styles.inputIconBtn}
                accessibilityRole="button"
                accessibilityLabel="Upload photo or document"
              >
                <Ionicons name="add" size={24} color={colors.textDark} />
              </TouchableOpacity>

              <TextInput
                ref={chatInputRef}
                value={inputText}
                onChangeText={(text) => {
                  setInputText(text);
                  if (!text.trim() && editingMessageId) {
                    setEditingMessageId(null);
                  }
                }}
                placeholder={
                  isRecording
                    ? t('speakNowPlaceholder')
                    : transcribing
                      ? t('finalizingVoicePlaceholder')
                      : isAuthenticated
                        ? t('askPlaceholder')
                        : t('signInToChatPlaceholder')
                }
                placeholderTextColor={colors.textSubtle}
                style={[styles.textInput, { color: colors.textDark }]}
                multiline
                maxLength={2000}
                returnKeyType="send"
                onSubmitEditing={() => sendMessage()}
              />

              <TouchableOpacity
                onPress={handleMic}
                disabled={transcribing}
                style={styles.inputIconBtn}
                accessibilityRole="button"
                accessibilityLabel={isRecording ? 'Stop recording' : 'Voice input'}
              >
                {transcribing ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : isRecording ? (
                  <GoogleVoiceWave level={voiceLevelAnim} />
                ) : (
                  <Ionicons
                    name="mic-outline"
                    size={22}
                    color={colors.textMuted}
                  />
                )}
              </TouchableOpacity>

              {Platform.OS !== 'web' && !canSend ? (
                <TouchableOpacity
                  onPress={() => {
                    if (!requireLoginPrompt('use live voice conversation')) return;
                    stopLiveVoiceCapture();
                    stopTtsPlayback();
                    Keyboard.dismiss();
                    setLiveVoiceOpen(true);
                  }}
                  activeOpacity={0.85}
                  style={styles.inputIconBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Start live voice conversation"
                >
                  <LinearGradient
                    colors={[colors.primary, '#7C3AED']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="pulse" size={18} color="#FFFFFF" />
                  </LinearGradient>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={() => sendMessage()}
                  disabled={!canSend}
                  style={styles.inputIconBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                >
                  {sending ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Ionicons
                      name="paper-plane-outline"
                      size={20}
                      color={canSend ? colors.primary : colors.textSubtle}
                    />
                  )}
                </TouchableOpacity>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>

        {/* Mobile-Only ChatGPT-Style Live Speech-to-Speech Modal */}
        {Platform.OS !== 'web' ? (
          <LiveVoiceModal
            visible={liveVoiceOpen}
            onClose={() => setLiveVoiceOpen(false)}
            sessionId={activeSessionId}
            history={messages.slice(-24).map((m) => ({ role: m.role, content: m.text }))}
            language={language}
            voicePref={voicePref}
            onUpdateVoicePref={(patch) => setVoicePref(patch)}
            onTurnCompleted={({ sessionId: nextSid, userMessage, assistantMessage }) => {
              if (nextSid && nextSid !== activeSessionId) {
                setActiveSessionId(nextSid);
                void loadSessions();
              }
              setMessages((prev) => [...prev, userMessage, assistantMessage]);
            }}
            onQuotaBlocked={(kind) => {
              if (kind === 'guest') {
                requireLoginPrompt('continue chatting with AISA™');
                return;
              }
              Alert.alert(
                'Plan Limit Reached',
                'You have used your current chat or voice allowance. Upgrade to AISA™ Plus (₹99/mo) or add a ₹49 Voice Top-Up to continue.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Upgrade Plan', onPress: () => router.push('/plans') },
                ]
              );
            }}
          />
        ) : null}

        {/* Shared Chat Account Creation Gate Modal */}
        <Modal
          visible={Boolean(pendingShareGateId) || openingSharedChat}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => {
            if (!openingSharedChat) {
              setPendingShareGateId(null);
              void setStoredPendingShareId(null);
            }
          }}
        >
          <View style={styles.shareGateOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => {
                if (!openingSharedChat) {
                  setPendingShareGateId(null);
                  void setStoredPendingShareId(null);
                }
              }}
            />
            <LinearGradient
              colors={colors.modalGradient}
              locations={[0, 0.5, 1]}
              style={[styles.shareGateCard, { borderColor: colors.suggestionBorder }]}
            >
              {openingSharedChat ? (
                <View style={styles.shareGateLoadingWrap}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={[styles.shareGateDesc, { color: colors.textMuted, marginBottom: 0 }]}>
                    {t('sharedChatOpeningLabel')}
                  </Text>
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    onPress={() => {
                      setPendingShareGateId(null);
                      void setStoredPendingShareId(null);
                    }}
                    style={[styles.shareGateCloseBtn, { backgroundColor: colors.backBtnBg }]}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="close" size={18} color={colors.textMuted} />
                  </TouchableOpacity>

                  <Image
                    source={AISA_LOGO}
                    style={{ width: 52, height: 52, marginBottom: 12 }}
                    resizeMode="contain"
                  />

                  <Text style={[styles.shareGateTitle, { color: colors.textDark }]}>
                    {t('sharedChatGateTitle')}
                  </Text>
                  <Text style={[styles.shareGateDesc, { color: colors.textMuted }]}>
                    {t('sharedChatGateMsg')}
                  </Text>

                  <TouchableOpacity
                    onPress={() => {
                      const sid = pendingShareGateId;
                      setPendingShareGateId(null);
                      router.push(
                        sid
                          ? { pathname: '/signup', params: { shareId: sid } }
                          : '/signup'
                      );
                    }}
                    activeOpacity={0.88}
                    style={styles.shareGatePrimaryWrap}
                  >
                    <LinearGradient
                      colors={[colors.primary, '#7C3AED']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.shareGatePrimaryBtn}
                    >
                      <Ionicons name="person-add-outline" size={17} color="#FFFFFF" />
                      <Text style={styles.shareGatePrimaryText}>
                        {t('sharedChatCreateAccountBtn')}
                      </Text>
                    </LinearGradient>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      const sid = pendingShareGateId;
                      setPendingShareGateId(null);
                      router.push(
                        sid
                          ? { pathname: '/login', params: { shareId: sid } }
                          : '/login'
                      );
                    }}
                    activeOpacity={0.8}
                    style={[
                      styles.shareGateSecondaryBtn,
                      {
                        backgroundColor: colors.surfaceBg,
                        borderColor: colors.borderLight,
                      },
                    ]}
                  >
                    <Text style={[styles.shareGateSecondaryText, { color: colors.primaryText }]}>
                      {t('sharedChatLoginBtn')}
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </LinearGradient>
          </View>
        </Modal>

        {/* Chat Sessions History Modal */}
        <UploadAnalyzeModal
          visible={uploadModalVisible}
          onClose={() => setUploadModalVisible(false)}
          onTakePhoto={() => void pickPhoto('camera')}
          onChoosePhoto={() => void pickPhoto('gallery')}
          onUploadDocument={() => void pickDocument()}
        />

        <LoginRequiredModal
          visible={Boolean(loginPromptAction)}
          actionLabel={loginPromptAction || 'continue'}
          onClose={() => setLoginPromptAction(null)}
          onSignIn={() => {
            setLoginPromptAction(null);
            router.push('/login');
          }}
        />

        <Modal
          visible={sessionsModalVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setSessionsModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.modalCard, { backgroundColor: colors.cardBg }]}>
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                  {t('chatSessionsTitle')}
                </Text>
                <TouchableOpacity
                  onPress={() => setSessionsModalVisible(false)}
                >
                  <Ionicons name="close" size={22} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              {loadingSessions ? (
                <ActivityIndicator
                  size="small"
                  color={colors.primary}
                  style={{ marginVertical: 20 }}
                />
              ) : sessions.length === 0 ? (
                <Text style={[styles.emptySessions, { color: colors.textMuted }]}>
                  {t('noSavedSessions')}
                </Text>
              ) : (
                <FlatList
                  data={sessions}
                  keyExtractor={(item, idx) =>
                    item.sessionId || item._id || item.id || `sess-${idx}`
                  }
                  style={{ maxHeight: 340 }}
                  renderItem={({ item }) => {
                    const sid = item.sessionId || item._id || item.id || '';
                    const isCurrent = sid === activeSessionId;
                    return (
                      <View
                        style={[
                          styles.sessionRow,
                          { borderColor: colors.cardBorder },
                          isCurrent && {
                            backgroundColor: colors.pillBg,
                            borderColor: colors.suggestionBorder,
                          },
                        ]}
                      >
                        <TouchableOpacity
                          onPress={() => handleOpenSession(item)}
                          style={styles.sessionTitleBtn}
                        >
                          <Text
                            style={[styles.sessionTitle, { color: colors.textDark }]}
                            numberOfLines={1}
                          >
                            {item.title || t('untitledChat')}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => {
                            setRenameTarget(item);
                            setRenameText(item.title || '');
                          }}
                          style={styles.sessionIconBtn}
                        >
                          <Ionicons
                            name="pencil-outline"
                            size={16}
                            color={colors.primaryText}
                          />
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => handleDeleteSession(sid)}
                          style={styles.sessionIconBtn}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color="#EF4444"
                          />
                        </TouchableOpacity>
                      </View>
                    );
                  }}
                />
              )}
            </View>
          </View>
        </Modal>

        {/* Rename Session Modal */}
        <Modal
          visible={Boolean(renameTarget)}
          transparent
          animationType="fade"
          onRequestClose={() => setRenameTarget(null)}
        >
          <View
            style={styles.modalOverlay}
            onTouchEnd={dismissKeyboardOnOutsideTap}
          >
            <View style={[styles.modalCard, { backgroundColor: colors.cardBg }]}>
              <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                {t('renameSessionTitle')}
              </Text>
              <TextInput
                value={renameText}
                onChangeText={setRenameText}
                placeholder={t('enterSessionTitlePlaceholder')}
                placeholderTextColor={colors.textSubtle}
                style={[
                  styles.renameInput,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.borderLight,
                    color: colors.textDark,
                  },
                ]}
              />
              <View style={styles.renameActions}>
                <TouchableOpacity
                  onPress={() => setRenameTarget(null)}
                  style={[
                    styles.renameCancelBtn,
                    { backgroundColor: colors.surfaceBg },
                  ]}
                >
                  <Text style={[styles.renameCancelText, { color: colors.textMuted }]}>
                    {t('cancel')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleConfirmRename}
                  style={[styles.renameSaveBtn, { backgroundColor: colors.primary }]}
                >
                  <Text style={styles.renameSaveText}>{t('save')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Prompt & Output Versions Modal */}
        <Modal
          visible={Boolean(versionsModalState)}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setVersionsModalState(null)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.versionsModalCard,
                {
                  backgroundColor: colors.cardBg,
                  borderColor: colors.cardBorder,
                },
              ]}
            >
              <View
                style={[
                  styles.versionsHeader,
                  { borderBottomColor: colors.borderLight },
                ]}
              >
                <Text style={[styles.versionsTitle, { color: colors.textDark }]}>
                  {t('versionsTitle')}
                </Text>
                <TouchableOpacity
                  onPress={() => setVersionsModalState(null)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Close versions"
                >
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.versionsScroll}
                contentContainerStyle={styles.versionsScrollContent}
                showsVerticalScrollIndicator
              >
                {(
                  versionsModalState?.versions[versionsModalState.selectedIndex]
                    ?.branchMessages || []
                ).map((verMsg) => {
                  const isVerUser = verMsg.role === 'user';
                  return (
                    <View
                      key={verMsg.id}
                      style={[
                        styles.versionsMsgWrap,
                        isVerUser
                          ? styles.messageWrapperUser
                          : styles.messageWrapperAssistant,
                      ]}
                    >
                      <View
                        style={
                          isVerUser
                            ? [styles.userBubble, { backgroundColor: colors.primary }]
                            : styles.assistantBubble
                        }
                      >
                        {isVerUser ? (
                          <Text style={[styles.messageText, styles.userMessageText]}>
                            {verMsg.text}
                          </Text>
                        ) : (
                          <MarkdownMessage
                            text={parseClarifyingMessage(verMsg.text, languageCode).cleanText}
                            colors={colors}
                            formatMath={formatReadableMath}
                          />
                        )}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              <View
                style={[
                  styles.versionsFooter,
                  { borderTopColor: colors.borderLight },
                ]}
              >
                <View style={styles.versionsStepper}>
                  <TouchableOpacity
                    disabled={!versionsModalState || versionsModalState.selectedIndex <= 0}
                    onPress={() =>
                      setVersionsModalState((prev) =>
                        prev && prev.selectedIndex > 0
                          ? { ...prev, selectedIndex: prev.selectedIndex - 1 }
                          : prev
                      )
                    }
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={styles.versionArrowBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Previous version"
                  >
                    <Ionicons
                      name="chevron-back"
                      size={17}
                      color={
                        !versionsModalState || versionsModalState.selectedIndex <= 0
                          ? colors.textSubtle
                          : colors.textDark
                      }
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() =>
                      setVersionsModalState((prev) =>
                        prev && prev.versions.length > 1
                          ? {
                              ...prev,
                              selectedIndex:
                                (prev.selectedIndex + 1) % prev.versions.length,
                            }
                          : prev
                      )
                    }
                    activeOpacity={0.7}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel="Switch version"
                  >
                    <Text style={[styles.versionLabelText, { color: colors.textDark }]}>
                      Version {(versionsModalState?.selectedIndex ?? 0) + 1}
                      {versionsModalState &&
                      versionsModalState.versions.length > 1
                        ? ` / ${versionsModalState.versions.length}`
                        : ''}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={
                      !versionsModalState ||
                      versionsModalState.selectedIndex >=
                        versionsModalState.versions.length - 1
                    }
                    onPress={() =>
                      setVersionsModalState((prev) =>
                        prev && prev.selectedIndex < prev.versions.length - 1
                          ? { ...prev, selectedIndex: prev.selectedIndex + 1 }
                          : prev
                      )
                    }
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={styles.versionArrowBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Next version"
                  >
                    <Ionicons
                      name="chevron-forward"
                      size={17}
                      color={
                        !versionsModalState ||
                        versionsModalState.selectedIndex >=
                          versionsModalState.versions.length - 1
                          ? colors.textSubtle
                          : colors.textDark
                      }
                    />
                  </TouchableOpacity>
                </View>

                <View style={styles.versionsActionCol}>
                  <TouchableOpacity
                    onPress={() => setVersionsModalState(null)}
                    activeOpacity={0.82}
                    style={[
                      styles.versionSecondaryBtn,
                      {
                        backgroundColor: colors.surfaceBg,
                        borderColor: colors.borderLight,
                      },
                    ]}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.versionSecondaryText,
                        { color: colors.textDark },
                      ]}
                    >
                      Return to current version
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleBranchInNewChat}
                    activeOpacity={0.85}
                    style={[
                      styles.versionPrimaryBtn,
                      { backgroundColor: colors.primary },
                    ]}
                    accessibilityRole="button"
                  >
                    <Text style={styles.versionPrimaryText}>
                      Branch in new chat
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  subHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 6,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 4,
  },
  newChatBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  welcomeContainer: {
    width: '100%',
    alignItems: 'center',
  },
  welcomeBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 8,
  },
  welcomeAisaWordmark: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  welcomeTitle: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '800',
    color: COLORS.textDark,
    letterSpacing: 0.4,
    paddingRight: 2,
  },
  welcomeTitleCompact: {
    fontSize: 18.5,
    lineHeight: 23,
  },
  welcomeTm: {
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: '800',
    marginTop: 1,
    marginLeft: 1.5,
    paddingRight: 2,
  },
  welcomeDesc: {
    marginTop: 14,
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  suggestionsList: {
    marginTop: 22,
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  suggestionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.suggestionBg,
    borderWidth: 1,
    borderColor: COLORS.suggestionBorder,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    maxWidth: '92%',
  },
  suggestionText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primaryText,
  },
  chatList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  messageWrapper: {
    width: '100%',
  },
  messageWrapperUser: {
    alignItems: 'flex-end',
  },
  messageWrapperAssistant: {
    alignItems: 'flex-start',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    maxWidth: '100%',
  },
  messageRowUser: {
    justifyContent: 'flex-end',
  },
  messageRowAssistant: {
    width: '100%',
    justifyContent: 'flex-start',
  },
  messageActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  messageActionsUser: {
    justifyContent: 'flex-end',
    paddingRight: 4,
  },
  messageActionsAssistant: {
    justifyContent: 'flex-start',
    marginLeft: 0,
  },
  msgActionBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 10,
  },
  userBubble: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    width: '100%',
    paddingHorizontal: 2,
    paddingVertical: 4,
    backgroundColor: 'transparent',
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
  },
  userMessageText: {
    color: COLORS.white,
  },
  assistantMessageText: {
    color: COLORS.textDark,
    lineHeight: 23,
  },
  typingRow: {
    marginTop: 4,
    alignItems: 'center',
    gap: 8,
  },
  typingLogo: {
    width: 28,
    height: 28,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
    paddingVertical: 10,
  },
  typingDot: {
    width: 7.5,
    height: 7.5,
    borderRadius: 4,
  },
  inputWrapper: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: Platform.OS === 'ios' ? 6 : 12,
    gap: 8,
  },
  attachPreviewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  attachThumb: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  attachDocIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachPreviewTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  attachPreviewSub: {
    fontSize: 11,
  },
  bubbleImage: {
    width: 190,
    height: 150,
    borderRadius: 12,
    marginBottom: 6,
  },
  bubbleDocBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 6,
  },
  bubbleDocText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 28,
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
    minHeight: 52,
    shadowColor: '#3B2FA3',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  inputIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    color: COLORS.textDark,
    paddingHorizontal: 8,
    paddingVertical: 6,
    maxHeight: 110,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySessions: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 20,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
    gap: 6,
  },
  sessionRowActive: {
    backgroundColor: '#F3EEFF',
    borderColor: '#C4B5FD',
  },
  sessionTitleBtn: {
    flex: 1,
  },
  sessionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  sessionIconBtn: {
    padding: 6,
  },
  renameInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    marginTop: 10,
    marginBottom: 14,
  },
  renameActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  renameCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  renameCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  renameSaveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#6D4AFF',
  },
  renameSaveText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  versionsModalCard: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '82%',
    alignSelf: 'center',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  versionsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  versionsTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  versionsScroll: {
    maxHeight: 420,
  },
  versionsScrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  versionsMsgWrap: {
    width: '100%',
  },
  versionsFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  versionsStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  versionArrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  versionLabelText: {
    fontSize: 13.5,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  versionsActionCol: {
    alignItems: 'flex-end',
    gap: 8,
    flexShrink: 1,
  },
  versionSecondaryBtn: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  versionSecondaryText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  versionPrimaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  versionPrimaryText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  shareGateOverlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 17, 26, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  shareGateCard: {
    width: '100%',
    maxWidth: 365,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    borderWidth: 1.2,
    shadowColor: '#3B2FA3',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 12,
  },
  shareGateLoadingWrap: {
    paddingVertical: 18,
    alignItems: 'center',
    gap: 12,
  },
  shareGateCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareGateTitle: {
    fontSize: 18.5,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  shareGateDesc: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
  },
  shareGatePrimaryWrap: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 10,
  },
  shareGatePrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13.5,
  },
  shareGatePrimaryText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  shareGateSecondaryBtn: {
    width: '100%',
    paddingVertical: 11.5,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareGateSecondaryText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
