import { API_BASE_URL } from '../constants/env';
import { apiClient, getAuthToken, resolveAssetUrl } from './apiClient';
import { getStoredUser } from './secureStorage';

export interface ApiAgent {
  _id: string;
  id?: string;
  slug?: string;
  agentName: string;
  description?: string;
  category?: string;
  platform?: string;
  avatar?: string;
  avatarMeta?: {
    url?: string;
  };
  url?: string;
  playStoreUrl?: string;
  appStoreUrl?: string;
  androidUrl?: string;
  iosUrl?: string;
  apkUrl?: string;
  downloadUrl?: string;
  status?: string;
  visibility?: string;
  pricing?: {
    type?: string;
    plans?: unknown[];
  };
  access?: {
    redirectUrl?: string;
  };
}

export interface BuyAgentPayload {
  plan?: string;
}

export interface ApiResponse<T = unknown> {
  success?: boolean;
  message?: string;
  data?: T;
}

export interface ChatSession {
  _id?: string;
  id?: string;
  sessionId?: string;
  title?: string;
  isPinned?: boolean;
  pinnedAt?: string | null;
  isLocked?: boolean;
  isArchived?: boolean;
  projectName?: string;
  shareId?: string;
  isShared?: boolean;
  updatedAt?: string;
  createdAt?: string;
}

export interface ChatMessageRecord {
  _id?: string;
  id?: string;
  role: 'user' | 'assistant';
  content?: string;
  text?: string;
  message?: string;
  createdAt?: string;
}

function extractAgentList(
  data: ApiAgent[] | { agents?: ApiAgent[]; data?: ApiAgent[] }
): NormalizedAgent[] {
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.agents)
      ? data.agents
      : Array.isArray(data?.data)
        ? data.data
        : [];
  return list.map(normalizeAgent);
}

/**
 * Normalizes raw agent records and resolves relative avatar paths against https://aimall24.com.
 */
export function normalizeAgent(
  raw: ApiAgent
): ApiAgent & { resolvedAvatar: string | null } {
  const avatarSource = raw.avatar || raw.avatarMeta?.url || null;
  return {
    ...raw,
    id: raw.id || raw._id,
    resolvedAvatar: resolveAssetUrl(avatarSource),
  };
}

export type NormalizedAgent = ReturnType<typeof normalizeAgent>;

let cachedAgents: NormalizedAgent[] | null = null;

/**
 * GET /agents (with /agents/marketplace?limit=200 fallback) — Fetch all marketplace agents.
 */
export async function getMarketplaceAgents(
  forceRefresh = false
): Promise<NormalizedAgent[]> {
  if (!forceRefresh && cachedAgents && cachedAgents.length > 0) {
    return cachedAgents;
  }
  try {
    const { data } = await apiClient.get<
      ApiAgent[] | { agents?: ApiAgent[]; data?: ApiAgent[] }
    >('/agents');
    cachedAgents = extractAgentList(data);
    return cachedAgents;
  } catch {
    const { data } = await apiClient.get<
      ApiAgent[] | { agents?: ApiAgent[]; data?: ApiAgent[] }
    >('/agents/marketplace?limit=200');
    cachedAgents = extractAgentList(data);
    return cachedAgents;
  }
}

/**
 * GET /agents — List all marketplace agents.
 */
export async function getAgents(forceRefresh = false): Promise<NormalizedAgent[]> {
  return getMarketplaceAgents(forceRefresh);
}

/**
 * GET /agents/:id or /agents/:id/details — Fetch single agent details.
 */
export async function getAgentDetails(
  id: string,
  authenticated = false
): Promise<NormalizedAgent> {
  const endpoint = authenticated ? `/agents/${id}/details` : `/agents/${id}`;
  const { data } = await apiClient.get<
    ApiAgent | { agent?: ApiAgent; data?: ApiAgent }
  >(endpoint);
  const raw =
    typeof data === 'object' && data !== null && 'agent' in data && data.agent
      ? data.agent
      : typeof data === 'object' && data !== null && 'data' in data && data.data
        ? data.data
        : (data as ApiAgent);
  return normalizeAgent(raw);
}

/**
 * POST /agents/buy/:id — Subscribe to or purchase a free/paid agent.
 */
export async function buyAgent(
  agentId: string,
  payload?: BuyAgentPayload
): Promise<ApiResponse> {
  const { data } = await apiClient.post<ApiResponse>(
    `/agents/buy/${encodeURIComponent(agentId)}`,
    payload ?? {}
  );
  return data;
}

/**
 * GET /agents/me (or POST /agents/get_my_agents fallback) — Fetch user's subscribed/owned agents.
 */
export async function getMyAgents(): Promise<NormalizedAgent[]> {
  try {
    const { data } = await apiClient.get<
      ApiAgent[] | { agents?: ApiAgent[]; data?: ApiAgent[] }
    >('/agents/me');
    return extractAgentList(data);
  } catch {
    const { data } = await apiClient.post<
      ApiAgent[] | { agents?: ApiAgent[]; data?: ApiAgent[] }
    >('/agents/get_my_agents', {});
    return extractAgentList(data);
  }
}

/**
 * /aibiz — AI Biz endpoints wrapper.
 */
export const aibizApi = {
  async getOverview<T = unknown>(): Promise<T> {
    const { data } = await apiClient.get<T>('/aibiz/history');
    return data;
  },
  async post<T = unknown, B = Record<string, unknown>>(
    subPath = '',
    body?: B
  ): Promise<T> {
    const cleanPath = subPath
      ? subPath.startsWith('/')
        ? subPath
        : `/${subPath}`
      : '';
    const { data } = await apiClient.post<T>(`/aibiz${cleanPath}`, body);
    return data;
  },
};

/* ---------------- Chat & Sessions ---------------- */

/**
 * GET /chat — List user/guest chat sessions.
 */
export async function getChatSessions(): Promise<ChatSession[]> {
  const { data } = await apiClient.get<
    ChatSession[] | { sessions?: ChatSession[]; chats?: ChatSession[]; data?: ChatSession[] }
  >('/chat');
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.sessions)) return data.sessions;
  if (Array.isArray(data?.chats)) return data.chats;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

/**
 * GET /chat/:sessionId — Load a session's messages.
 */
export async function getChatSessionMessages(sessionId: string): Promise<{
  sessionId: string;
  title?: string;
  messages: ChatMessageRecord[];
}> {
  const { data } = await apiClient.get<{
    _id?: string;
    id?: string;
    title?: string;
    messages?: ChatMessageRecord[];
    data?: { messages?: ChatMessageRecord[]; title?: string };
  }>(`/chat/${encodeURIComponent(sessionId)}`);

  const msgs = Array.isArray(data?.messages)
    ? data.messages
    : Array.isArray(data?.data?.messages)
      ? data.data.messages
      : [];

  return {
    sessionId: data?._id || data?.id || sessionId,
    title: data?.title || data?.data?.title,
    messages: msgs,
  };
}

export interface ChatApiPayload {
  content: string;
  displayContent?: string;
  message?: string;
  sessionId?: string | null;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  agentId?: string;
  language?: string;
  systemInstruction?: string;
  image?: Array<{ mimeType: string; base64Data: string }>;
  document?: Array<{ name?: string; mimeType: string; base64Data: string }>;
}

export interface ChatApiResponse {
  reply?: string;
  response?: string;
  message?: string;
  content?: string;
  answer?: string;
  text?: string;
  sessionId?: string;
  _id?: string;
  id?: string;
  messageId?: string;
}

/**
 * POST /chat (new session) or POST /chat/:sessionId/message (existing session).
 */
export async function sendChatMessage(
  payload: ChatApiPayload
): Promise<{
  reply: string;
  sessionId?: string;
  messageId?: string;
  userMessageId?: string;
}> {
  const sid =
    payload.sessionId ||
    `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const cleanUserText = (payload.displayContent ?? payload.content).trim();
  const explicitLang = payload.language?.trim();
  const shouldInjectLangHint =
    Boolean(explicitLang) &&
    explicitLang!.toLowerCase() !== 'english' &&
    !payload.content.toLowerCase().includes(`reply in ${explicitLang!.toLowerCase()}`);
  const effectivePrompt = shouldInjectLangHint
    ? `${payload.content}\n\n(Please reply in ${explicitLang})`
    : payload.content;

  const { data } = await apiClient.post<ChatApiResponse | string>('/chat', {
    content: effectivePrompt,
    message: effectivePrompt,
    history: payload.history ?? [],
    sessionId: sid,
    ...(payload.agentId ? { agentId: payload.agentId } : {}),
    ...(payload.language ? { language: payload.language } : {}),
    ...(payload.systemInstruction ? { systemInstruction: payload.systemInstruction } : {}),
    ...(payload.image?.length ? { image: payload.image } : {}),
    ...(payload.document?.length ? { document: payload.document } : {}),
  });

  const reply =
    typeof data === 'string'
      ? data
      : data.reply ||
        data.response ||
        data.answer ||
        data.content ||
        data.message ||
        data.text ||
        'Response received.';

  const assistantMsgId =
    typeof data !== 'string' && data.messageId
      ? data.messageId
      : `ai_${Date.now()}`;
  const userMsgId = `user_${Date.now()}`;
  const sessionTitle =
    cleanUserText.slice(0, 42) || 'New Chat';

  // Persist both user prompt and AI reply only when Chat Conversation History is enabled
  try {
    const storedUser = await getStoredUser<{
      personalizations?: { saveHistory?: boolean };
    }>();
    const shouldSaveHistory = storedUser?.personalizations?.saveHistory !== false;

    if (shouldSaveHistory) {
      await apiClient.post(`/chat/${encodeURIComponent(sid)}/message`, {
        title: sessionTitle,
        message: {
          id: userMsgId,
          role: 'user',
          content: cleanUserText,
          timestamp: Date.now(),
        },
      });
      await apiClient.post(`/chat/${encodeURIComponent(sid)}/message`, {
        title: sessionTitle,
        message: {
          id: assistantMsgId,
          role: 'assistant',
          content: reply,
          timestamp: Date.now(),
        },
      });
    }
  } catch (saveErr) {
    console.warn('[Chat] Failed to persist chat history:', saveErr);
  }

  return {
    reply,
    sessionId: sid,
    messageId: assistantMsgId,
    userMessageId: userMsgId,
  };
}

/**
 * POST /feedback — Submit thumbs-up / thumbs-down rating for an assistant response.
 */
export async function submitMessageFeedback(payload: {
  sessionId: string;
  messageId: string;
  type: 'thumbs_up' | 'thumbs_down';
  prompt?: string;
  responseText?: string;
  userName?: string;
  userEmail?: string;
  details?: string;
}): Promise<ApiResponse> {
  const { data } = await apiClient.post<ApiResponse>('/feedback', payload);
  return data;
}

/**
 * POST /chat/:sessionId/share — Generate a shareable URL for a chat session.
 */
export async function shareChatSession(
  sessionId: string,
  messages?: Array<{ role: 'user' | 'assistant'; content: string }>,
  title?: string
): Promise<{ shareId: string; shareUrl: string }> {
  const { data } = await apiClient.post<{
    shareId?: string;
    shareUrl?: string;
  }>(`/chat/${encodeURIComponent(sessionId)}/share`, {
    ...(messages?.length ? { messages } : {}),
    ...(title ? { title } : {}),
  });
  const shareId = data.shareId || sessionId;
  const shareUrl =
    data.shareUrl || `${API_BASE_URL}/chat/shared/${encodeURIComponent(shareId)}`;
  return { shareId, shareUrl };
}

/**
 * POST /chat/shared/:shareId/continue — Opens/forks a shared chat into the
 * signed-in user's own account so they can read and continue chatting in it.
 * Falls back to GET /chat/shared/:shareId?format=json + local session clone
 * if the remote server hasn't deployed /continue yet.
 */
export async function continueSharedChatSession(shareId: string): Promise<{
  sessionId: string;
  title?: string;
  messages: ChatMessageRecord[];
}> {
  const encodedShareId = encodeURIComponent(shareId);
  try {
    const { data } = await apiClient.post<{
      sessionId?: string;
      title?: string;
      messages?: ChatMessageRecord[];
    }>(`/chat/shared/${encodedShareId}/continue`, {});

    if (data?.sessionId) {
      return {
        sessionId: data.sessionId,
        title: data.title,
        messages: Array.isArray(data.messages) ? data.messages : [],
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const isRouteMissing =
      msg.includes('404') || msg.toLowerCase().includes('cannot post');
    if (!isRouteMissing) {
      throw err;
    }
  }

  // Fallback for older backend servers: load shared messages and persist into a new user session
  const { data: sharedData } = await apiClient.get<{
    sessionId?: string;
    title?: string;
    messages?: ChatMessageRecord[];
  }>(`/chat/shared/${encodedShareId}?format=json`);

  const sharedMessages = Array.isArray(sharedData?.messages)
    ? sharedData.messages
    : [];
  const title = sharedData?.title || 'Shared AISA™ Chat';
  const newSessionId = `sess_shared_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  for (let idx = 0; idx < sharedMessages.length; idx++) {
    const m = sharedMessages[idx];
    const content = (m.content || m.text || m.message || '').trim();
    if (!content) continue;
    await apiClient.post(`/chat/${encodeURIComponent(newSessionId)}/message`, {
      title,
      message: {
        id: m.id || m._id || `shared_msg_${Date.now()}_${idx}`,
        role:
          String(m.role) === 'assistant' || String(m.role) === 'model'
            ? 'assistant'
            : 'user',
        content,
        timestamp: Date.now(),
      },
    });
  }

  return {
    sessionId: newSessionId,
    title,
    messages: sharedMessages,
  };
}

/**
 * GET /chat/lock-pin/status — Check if signed-in account has a 4-digit Chat Lock PIN.
 */
export async function getChatLockPinStatus(): Promise<{ hasPin: boolean }> {
  const { data } = await apiClient.get<{ hasPin?: boolean }>('/chat/lock-pin/status');
  return { hasPin: Boolean(data?.hasPin) };
}

/**
 * POST /chat/lock-pin/setup — Create & persist 4-digit Chat Lock PIN on account.
 */
export async function setupChatLockPin(
  pin: string,
  confirmPin: string
): Promise<{ hasPin: boolean }> {
  const { data } = await apiClient.post<{ hasPin?: boolean }>('/chat/lock-pin/setup', {
    pin,
    confirmPin,
  });
  return { hasPin: Boolean(data?.hasPin) };
}

/**
 * POST /chat/lock-pin/verify — Verify 4-digit Chat Lock PIN against account.
 */
export async function verifyChatLockPin(pin: string): Promise<boolean> {
  const { data } = await apiClient.post<{ verified?: boolean }>('/chat/lock-pin/verify', {
    pin,
  });
  return Boolean(data?.verified);
}

/**
 * PATCH /chat/:sessionId/meta — Update pin, lock, archive, or project folder for a chat session.
 */
export async function updateChatSessionMeta(
  sessionId: string,
  updates: {
    isPinned?: boolean;
    isLocked?: boolean;
    isArchived?: boolean;
    projectName?: string;
    pin?: string;
  }
): Promise<ChatSession> {
  const { data } = await apiClient.patch<{ session?: ChatSession }>(
    `/chat/${encodeURIComponent(sessionId)}/meta`,
    updates
  );
  return data.session || {};
}

/**
 * PATCH /chat/:sessionId/title — Rename a chat session.
 */
export async function renameChatSession(
  sessionId: string,
  title: string
): Promise<ApiResponse> {
  const { data } = await apiClient.patch<ApiResponse>(
    `/chat/${encodeURIComponent(sessionId)}/title`,
    { title }
  );
  return data;
}

/**
 * DELETE /chat/:sessionId — Delete an entire chat session.
 */
export async function deleteChatSession(sessionId: string): Promise<ApiResponse> {
  const { data } = await apiClient.delete<ApiResponse>(
    `/chat/${encodeURIComponent(sessionId)}`
  );
  return data;
}

/**
 * DELETE /chat/:sessionId/message/:messageId — Delete a single message.
 */
export async function deleteChatMessage(
  sessionId: string,
  messageId: string
): Promise<ApiResponse> {
  const { data } = await apiClient.delete<ApiResponse>(
    `/chat/${encodeURIComponent(sessionId)}/message/${encodeURIComponent(messageId)}`
  );
  return data;
}

/* ---------------- Multimodal Utility Services ---------------- */

function buildSubEndpoint(base: string, subPath = ''): string {
  if (!subPath) return base;
  return `${base}${subPath.startsWith('/') ? subPath : `/${subPath}`}`;
}

const mobileTtsCache = new Map<string, string>();

export const voiceApi = {
  async process<T = unknown>(
    body: Record<string, unknown>,
    subPath = '/transcribe'
  ): Promise<T> {
    const { data } = await apiClient.post<T>(
      buildSubEndpoint('/voice', subPath),
      body
    );
    return data;
  },
  async transcribeAudioBase64(
    audioBase64: string,
    mimeType = 'audio/wav',
    fileName = `voice_${Date.now()}.wav`,
    language?: string
  ): Promise<string> {
    const { data } = await apiClient.post<{ text?: string }>('/voice/transcribe', {
      audioBase64,
      mimeType,
      fileName,
      ...(language ? { language } : {}),
    });
    return (data.text || '').trim();
  },
  async transcribeAudio(uri: string, language?: string): Promise<string> {
    const ext = uri.split('.').pop()?.toLowerCase() || 'm4a';
    const mimeType =
      ext === 'wav' ? 'audio/wav' : ext === 'webm' ? 'audio/webm' : 'audio/m4a';
    const fileName = `voice_${Date.now()}.${ext}`;

    const fileRes = await fetch(uri);
    const blob = await fileRes.blob();
    const audioBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to encode audio recording.'));
        }
      };
      reader.onerror = () => reject(new Error('Failed to read audio recording.'));
      reader.readAsDataURL(blob);
    });

    return this.transcribeAudioBase64(audioBase64, mimeType, fileName, language);
  },
  async synthesizeSpeechDataUri(
    text: string,
    languageCode = 'en-IN',
    options?: {
      voiceId?: string;
      rate?: number;
      pitch?: number;
      gender?: 'FEMALE' | 'MALE';
      preview?: boolean;
    }
  ): Promise<string> {
    const trimmed = text.slice(0, 2500).trim();
    const voiceId = (options?.voiceId || '').trim().toLowerCase();
    const rate = options?.rate ?? 1.0;
    const pitch = options?.pitch ?? 1.0;
    const gender = options?.gender ?? 'FEMALE';
    const preview = Boolean(options?.preview);
    const cacheKey = `${trimmed}|${languageCode}|${voiceId}|${rate}|${pitch}|${gender}`;
    const cached = mobileTtsCache.get(cacheKey);
    if (cached) return cached;

    const base = API_BASE_URL.replace(/\/+$/, '');
    const token = getAuthToken();
    const res = await fetch(`${base}/voice/synthesize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        text: trimmed,
        languageCode,
        ...(voiceId ? { voiceId } : {}),
        ...(preview ? { preview: true } : {}),
        gender,
        rate,
        pitch,
        format: 'json',
      }),
    });

    if (!res.ok) {
      let errMsg = `TTS failed (HTTP ${res.status})`;
      try {
        const errJson = (await res.json()) as { error?: string; message?: string };
        if (errJson?.error || errJson?.message) {
          errMsg = errJson.error || errJson.message || errMsg;
        }
      } catch {
        // Ignore non-JSON error body
      }
      throw new Error(errMsg);
    }

    const json = (await res.json()) as { audioBase64?: string; mimeType?: string };
    if (!json?.audioBase64) {
      throw new Error('Failed to decode synthesized speech.');
    }
    const dataUri = `data:${json.mimeType || 'audio/mpeg'};base64,${json.audioBase64}`;
    mobileTtsCache.set(cacheKey, dataUri);
    if (mobileTtsCache.size > 25) {
      const oldest = mobileTtsCache.keys().next().value;
      if (oldest) mobileTtsCache.delete(oldest);
    }
    return dataUri;
  },
  async converse(payload: {
    text?: string;
    audioBase64?: string;
    mimeType?: string;
    fileName?: string;
    sessionId?: string | null;
    history?: { role: 'user' | 'assistant'; content: string }[];
    language?: string;
    languageCode?: string;
    whisperLanguage?: string;
    voiceId?: string;
    rate?: number;
    pitch?: number;
  }): Promise<{
    empty?: boolean;
    sessionId?: string;
    transcript: string;
    reply: string;
    userMessageId?: string;
    messageId?: string;
    audioDataUri?: string;
    voice?: string;
    voiceId?: string;
    detectedScript?: string;
    language?: string;
  }> {
    const { data } = await apiClient.post<{
      empty?: boolean;
      sessionId?: string;
      transcript?: string;
      reply?: string;
      userMessageId?: string;
      messageId?: string;
      audioBase64?: string;
      mimeType?: string;
      voice?: string;
      voiceId?: string;
      detectedScript?: string;
      language?: string;
    }>('/voice/converse', payload);

    const audioDataUri = data.audioBase64
      ? `data:${data.mimeType || 'audio/mpeg'};base64,${data.audioBase64}`
      : undefined;

    return {
      empty: Boolean(data.empty),
      sessionId: data.sessionId,
      transcript: String(data.transcript || '').trim(),
      reply: String(data.reply || '').trim(),
      userMessageId: data.userMessageId,
      messageId: data.messageId,
      audioDataUri,
      voice: data.voice,
      voiceId: data.voiceId,
      detectedScript: data.detectedScript,
      language: data.language,
    };
  },
};

export const imageApi = {
  async generate<T = unknown>(
    body: Record<string, unknown>,
    subPath = '/generate'
  ): Promise<T> {
    const { data } = await apiClient.post<T>(
      buildSubEndpoint('/image', subPath),
      body
    );
    return data;
  },
};

export const videoApi = {
  async generate<T = unknown>(
    body: Record<string, unknown>,
    subPath = '/generate'
  ): Promise<T> {
    const { data } = await apiClient.post<T>(
      buildSubEndpoint('/video', subPath),
      body
    );
    return data;
  },
};

export const pdfApi = {
  async analyze<T = unknown>(
    body: Record<string, unknown>,
    subPath = '/analyze'
  ): Promise<T> {
    const { data } = await apiClient.post<T>(
      buildSubEndpoint('/pdf', subPath),
      body
    );
    return data;
  },
};
