import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useGlobalSearchParams } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { AiMallLogo } from './AiMallLogo';
import { AppTextInput as TextInput } from './AppTextInput';
import { resolveUserAvatarUrl } from '../services/apiClient';
import { dismissKeyboardOnOutsideTap } from '../utils/keyboardDismiss';
import {
  ChatSession,
  deleteChatSession,
  getChatLockPinStatus,
  getChatSessions,
  renameChatSession,
  setupChatLockPin,
  shareChatSession,
  updateChatSessionMeta,
  verifyChatLockPin,
} from '../services/aiMallApi';

interface CustomDrawerProps {
  state: {
    index: number;
    routes: Array<{ name: string }>;
  };
  navigation: {
    navigate: (name: string) => void;
    closeDrawer: () => void;
  };
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const AISA_LOGO = require('../../assets/aisa-logo.png');

interface NavItemConfig {
  routeName: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const NAV_ITEMS: NavItemConfig[] = [
  {
    routeName: 'index',
    label: 'NEW CHAT',
    icon: 'chatbox-outline',
  },
  {
    routeName: 'marketplace',
    label: 'MARKETPLACE',
    icon: 'bag-outline',
  },
];

/**
 * Custom sidebar drawer matching the AI MALL™ Light & Dark design
 * with top AISA / AI MALL™ switcher, CHAT & MARKETPLACE buttons,
 * and bottom NOTIFICATIONS, Profile, HELP & FAQ, and LOG OUT actions.
 */
export function CustomDrawerContent(props: CustomDrawerProps) {
  const { state, navigation } = props;
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated, logout } = useAuth();
  const { colors } = useTheme();
  const { t } = useLanguage();
  const activeRouteName = state.routes[state.index]?.name;
  const globalParams = useGlobalSearchParams<{ sessionId?: string }>();
  const activeSessionId = globalParams.sessionId?.trim() || '';
  const displayName = user?.name || t('guest');
  const avatarLetter = displayName.charAt(0).toUpperCase();
  const avatarUri = resolveUserAvatarUrl(user?.avatar);
  const [failedAvatarUri, setFailedAvatarUri] = useState<string | null>(null);
  const avatarError = Boolean(avatarUri && failedAvatarUri === avatarUri);
  const [accountPopupVisible, setAccountPopupVisible] = useState(false);

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [visibleRecentCount, setVisibleRecentCount] = useState(15);
  const [hasChatLockPin, setHasChatLockPin] = useState(false);
  const [lockedSectionExpanded, setLockedSectionExpanded] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [menuSession, setMenuSession] = useState<ChatSession | null>(null);
  const [renameSession, setRenameSession] = useState<ChatSession | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [projectSession, setProjectSession] = useState<ChatSession | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [pinModal, setPinModal] = useState<{
    mode: 'create' | 'verify';
    intent: 'lock' | 'unlock' | 'open';
    session: ChatSession;
  } | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const getSid = (s: ChatSession) => s.sessionId || s._id || s.id || '';

  const loadHistory = useCallback(async () => {
    if (!isAuthenticated) {
      setSessions([]);
      setHasChatLockPin(false);
      return;
    }
    try {
      setLoadingHistory(true);
      const [sessionsRes, pinStatusRes] = await Promise.allSettled([
        getChatSessions(),
        getChatLockPinStatus(),
      ]);
      if (sessionsRes.status === 'fulfilled') {
        setSessions(sessionsRes.value);
      }
      if (pinStatusRes.status === 'fulfilled') {
        setHasChatLockPin(pinStatusRes.value.hasPin);
      }
    } finally {
      setLoadingHistory(false);
    }
  }, [isAuthenticated]);

  const userAccountKey = isAuthenticated
    ? user?.id || user?._id || user?.email || 'auth'
    : 'guest';
  const [prevUserAccountKey, setPrevUserAccountKey] = useState(userAccountKey);
  if (userAccountKey !== prevUserAccountKey) {
    setPrevUserAccountKey(userAccountKey);
    setSessions([]);
    setHasChatLockPin(false);
    setShowArchived(false);
    setMenuSession(null);
    setRenameSession(null);
    setProjectSession(null);
    setPinModal(null);
  }

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void loadHistory();
    });
    return () => {
      cancelled = true;
    };
  }, [userAccountKey, state, loadHistory]);

  const archivedSessions = useMemo(
    () => sessions.filter((s) => Boolean(s.isArchived)),
    [sessions]
  );

  const activeSessions = useMemo(
    () => sessions.filter((s) => !s.isArchived),
    [sessions]
  );

  const lockedSessions = useMemo(
    () => activeSessions.filter((s) => Boolean(s.isLocked)),
    [activeSessions]
  );

  const unlockedSessions = useMemo(
    () => activeSessions.filter((s) => !s.isLocked),
    [activeSessions]
  );

  const projectGroups = useMemo(() => {
    const map = new Map<string, ChatSession[]>();
    for (const s of unlockedSessions) {
      const pName = s.projectName?.trim();
      if (!pName) continue;
      const list = map.get(pName) || [];
      list.push(s);
      map.set(pName, list);
    }
    return Array.from(map.entries()).map(([name, items]) => ({ name, items }));
  }, [unlockedSessions]);

  const pinnedSessions = useMemo(
    () => unlockedSessions.filter((s) => Boolean(s.isPinned) && !s.projectName?.trim()),
    [unlockedSessions]
  );

  const recentSessions = useMemo(
    () => unlockedSessions.filter((s) => !s.isPinned && !s.projectName?.trim()),
    [unlockedSessions]
  );

  const patchLocalSession = (sid: string, patch: Partial<ChatSession>) => {
    setSessions((prev) =>
      prev.map((item) => (getSid(item) === sid ? { ...item, ...patch } : item))
    );
  };

  const openPinDialog = (
    mode: 'create' | 'verify',
    intent: 'lock' | 'unlock' | 'open',
    session: ChatSession
  ) => {
    setPinInput('');
    setConfirmPinInput('');
    setPinError('');
    setPinModal({ mode, intent, session });
  };

  const navigateOpenSession = (sid: string) => {
    navigation.closeDrawer();
    router.navigate({ pathname: '/', params: { sessionId: sid } });
  };

  const handleOpenSession = (session: ChatSession) => {
    const sid = getSid(session);
    if (!sid) return;
    if (session.isLocked) {
      openPinDialog('verify', 'open', session);
      return;
    }
    navigateOpenSession(sid);
  };

  const handleTogglePin = async (session: ChatSession) => {
    const sid = getSid(session);
    if (!sid) return;
    setMenuSession(null);
    const nextPinned = !session.isPinned;
    try {
      await updateChatSessionMeta(sid, { isPinned: nextPinned });
      patchLocalSession(sid, { isPinned: nextPinned });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update pin state.';
      Alert.alert('Pin Error', msg);
    }
  };

  const handleToggleLock = async (session: ChatSession) => {
    const sid = getSid(session);
    if (!sid) return;
    setMenuSession(null);

    if (session.isLocked) {
      setTimeout(() => {
        openPinDialog('verify', 'unlock', session);
      }, 120);
      return;
    }

    let pinConfigured = hasChatLockPin;
    try {
      const status = await getChatLockPinStatus();
      pinConfigured = status.hasPin;
      setHasChatLockPin(status.hasPin);
    } catch {
      // Fall back to cached state if status check fails momentarily
    }

    if (!pinConfigured) {
      setTimeout(() => {
        openPinDialog('create', 'lock', session);
      }, 120);
      return;
    }

    try {
      await updateChatSessionMeta(sid, { isLocked: true });
      patchLocalSession(sid, { isLocked: true });
      setLockedSectionExpanded(true);
      if (sid === activeSessionId) {
        router.navigate({
          pathname: '/',
          params: { newChat: String(Date.now()), sessionId: '' },
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to lock chat.';
      Alert.alert('Lock Error', msg);
    }
  };

  const handleSubmitPinModal = async () => {
    if (!pinModal || busyAction) return;
    const sid = getSid(pinModal.session);
    if (!sid) return;

    const cleanPin = pinInput.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setPinError('Please enter a 4-digit numeric PIN.');
      return;
    }

    if (pinModal.mode === 'create') {
      const cleanConfirm = confirmPinInput.trim();
      if (!/^\d{4}$/.test(cleanConfirm)) {
        setPinError('Please confirm your 4-digit PIN.');
        return;
      }
      if (cleanPin !== cleanConfirm) {
        setPinError('PIN and Confirm PIN do not match.');
        return;
      }

      try {
        setBusyAction(true);
        setPinError('');
        await setupChatLockPin(cleanPin, cleanConfirm);
        setHasChatLockPin(true);
        await updateChatSessionMeta(sid, { isLocked: true });
        patchLocalSession(sid, { isLocked: true });
        setLockedSectionExpanded(true);
        setPinModal(null);
        if (sid === activeSessionId) {
          router.navigate({
            pathname: '/',
            params: { newChat: String(Date.now()), sessionId: '' },
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to save PIN.';
        setPinError(msg);
      } finally {
        setBusyAction(false);
      }
      return;
    }

    // verify mode ('open' or 'unlock')
    try {
      setBusyAction(true);
      setPinError('');
      if (pinModal.intent === 'unlock') {
        await updateChatSessionMeta(sid, { isLocked: false, pin: cleanPin });
        patchLocalSession(sid, { isLocked: false });
        setPinModal(null);
      } else {
        const verified = await verifyChatLockPin(cleanPin);
        if (!verified) {
          setPinError('Incorrect 4-digit PIN. Please try again.');
          return;
        }
        setPinModal(null);
        navigateOpenSession(sid);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Incorrect 4-digit PIN.';
      setPinError(msg);
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleArchive = async (session: ChatSession) => {
    const sid = getSid(session);
    if (!sid) return;
    setMenuSession(null);
    const nextArchived = !session.isArchived;
    try {
      await updateChatSessionMeta(sid, { isArchived: nextArchived });
      patchLocalSession(sid, { isArchived: nextArchived });
      if (nextArchived && sid === activeSessionId) {
        router.navigate({
          pathname: '/',
          params: { newChat: String(Date.now()), sessionId: '' },
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to archive chat.';
      Alert.alert('Archive Error', msg);
    }
  };

  const handleShareSession = async (session: ChatSession) => {
    const sid = getSid(session);
    if (!sid) return;
    setMenuSession(null);
    if (session.isLocked) {
      Alert.alert(
        'Chat Locked',
        'Unlock this chat with your 4-digit PIN before sharing.'
      );
      return;
    }
    try {
      const title = session.title?.trim() || 'AISA™ Chat';
      const { shareUrl } = await shareChatSession(sid, undefined, title);
      await Share.share(
        Platform.OS === 'ios'
          ? { title, url: shareUrl }
          : { title, message: shareUrl }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to share chat link.';
      Alert.alert('Share Error', msg);
    }
  };

  const handleSaveRename = async () => {
    if (!renameSession) return;
    const sid = getSid(renameSession);
    const trimmed = renameValue.trim();
    if (!sid || !trimmed || busyAction) return;
    try {
      setBusyAction(true);
      await renameChatSession(sid, trimmed);
      patchLocalSession(sid, { title: trimmed });
      setRenameSession(null);
      setRenameValue('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to rename chat.';
      Alert.alert('Rename Error', msg);
    } finally {
      setBusyAction(false);
    }
  };

  const handleAssignProject = async (targetSession: ChatSession, projectName: string) => {
    const sid = getSid(targetSession);
    if (!sid || busyAction) return;
    const cleanName = projectName.trim();
    try {
      setBusyAction(true);
      await updateChatSessionMeta(sid, { projectName: cleanName });
      patchLocalSession(sid, { projectName: cleanName });
      if (cleanName) {
        setExpandedProjects((prev) => ({ ...prev, [cleanName]: true }));
      }
      setProjectSession(null);
      setNewProjectName('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to move chat to project.';
      Alert.alert('Project Error', msg);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteSession = (session: ChatSession) => {
    const sid = getSid(session);
    if (!sid) return;
    setMenuSession(null);
    if (session.isLocked) {
      Alert.alert(
        'Chat Locked',
        'Please unlock this chat before deleting it.'
      );
      return;
    }
    Alert.alert(t('deleteChatTitle'), t('deleteChatMsg'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('deleteLabel'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteChatSession(sid);
            setSessions((prev) => prev.filter((s) => getSid(s) !== sid));
            if (sid === activeSessionId) {
              router.navigate({
                pathname: '/',
                params: { newChat: String(Date.now()), sessionId: '' },
              });
            }
          } catch (err) {
            const msg =
              err instanceof Error ? err.message : 'Unable to delete chat.';
            Alert.alert('Delete Error', msg);
          }
        },
      },
    ]);
  };

  const renderSessionRow = (
    item: ChatSession,
    idx: number,
    options?: { prefix?: string; indented?: boolean; isArchivedRow?: boolean }
  ) => {
    const sid = getSid(item) || `${options?.prefix || 'sess'}-${idx}`;
    const isCurrent = Boolean(activeSessionId) && sid === activeSessionId;
    const iconName: keyof typeof Ionicons.glyphMap = item.isLocked
      ? 'lock-closed-outline'
      : options?.isArchivedRow
        ? 'archive-outline'
        : 'chatbubble-ellipses-outline';

    return (
      <View
        key={sid}
        style={[
          styles.historyItem,
          options?.indented && styles.projectChildItem,
          {
            backgroundColor: isCurrent ? colors.pillBg : colors.cardBg,
            borderColor: isCurrent ? colors.suggestionBorder : colors.cardBorder,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.historyItemMain}
          activeOpacity={0.75}
          onPress={() => handleOpenSession(item)}
        >
          <Ionicons name={iconName} size={14} color={colors.primaryText} />
          <Text
            style={[styles.historyItemText, { color: colors.textDark }]}
            numberOfLines={1}
          >
            {item.title || 'New Chat'}
          </Text>
        </TouchableOpacity>
        {item.isPinned ? (
          <MaterialCommunityIcons
            name="pin"
            size={13}
            color={colors.primaryText}
          />
        ) : null}
        <TouchableOpacity
          onPress={() => setMenuSession(item)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={styles.dotsBtn}
          accessibilityRole="button"
          accessibilityLabel={`Chat options for ${item.title || 'New Chat'}`}
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={16}
            color={colors.textMuted}
          />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <LinearGradient
      colors={colors.drawerColors}
      locations={[0, 0.55, 1]}
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top, 16) + 8,
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      {/* Top Brand */}
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <Image
            source={AISA_LOGO}
            style={styles.brandLogo}
            resizeMode="contain"
            accessibilityLabel="AISA logo"
          />
          <View style={styles.brandWordmark}>
            <Text style={[styles.brandTitle, { color: colors.textDark }]} numberOfLines={1}>
              AISA
            </Text>
            <Text style={[styles.brandTm, { color: colors.textDark }]}>TM</Text>
          </View>
        </View>
      </View>

      {/* Main Navigation Buttons: CHAT & MARKETPLACE */}
      <View style={styles.navList}>
        {NAV_ITEMS.map((item) => {
          const isActive = activeRouteName === item.routeName;
          return (
            <TouchableOpacity
              key={item.routeName}
              style={[
                styles.navCard,
                isActive
                  ? {
                      backgroundColor: colors.pillBg,
                      borderColor: colors.suggestionBorder,
                    }
                  : {
                      backgroundColor: colors.cardBg,
                      borderColor: colors.cardBorder,
                    },
              ]}
              onPress={() => {
                navigation.closeDrawer();
                if (item.routeName === 'index') {
                  router.navigate({
                    pathname: '/',
                    params: { newChat: String(Date.now()), sessionId: '' },
                  });
                } else {
                  navigation.navigate(item.routeName);
                }
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
            >
              {item.routeName === 'marketplace' ? (
                <View style={styles.navLogoWrap}>
                  <AiMallLogo size={24} />
                </View>
              ) : (
                <View style={styles.navIconBadge}>
                  <Ionicons name={item.icon} size={17} color="#FFFFFF" />
                </View>
              )}
              <Text
                style={[
                  styles.navLabel,
                  { color: isActive ? colors.primaryText : colors.textMuted },
                ]}
              >
                {item.routeName === 'index'
                  ? t('newChat').toUpperCase()
                  : item.routeName === 'marketplace'
                    ? t('marketplace').toUpperCase()
                    : item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Scrollable Chat History Section */}
      <View style={styles.historySection}>
        <View style={styles.historyHeader}>
          <Text style={[styles.historyTitle, { color: colors.textMuted }]}>
            {showArchived ? t('archivedChats') : t('chatHistory')}
          </Text>
          {loadingHistory ? (
            <ActivityIndicator size="small" color={colors.primaryText} />
          ) : isAuthenticated ? (
            <View style={styles.historyHeaderActions}>
              {archivedSessions.length > 0 || showArchived ? (
                <TouchableOpacity
                  onPress={() => setShowArchived((prev) => !prev)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={[
                    styles.headerMiniBtn,
                    showArchived && { backgroundColor: colors.pillBg },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={showArchived ? 'Show active chats' : 'Show archived chats'}
                >
                  <Ionicons
                    name="archive-outline"
                    size={14}
                    color={showArchived ? colors.primary : colors.textMuted}
                  />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => void loadHistory()}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.headerMiniBtn}
                accessibilityRole="button"
                accessibilityLabel="Refresh chat history"
              >
                <Ionicons name="refresh" size={14} color={colors.primaryText} />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {!isAuthenticated ? (
          <Text style={[styles.historyEmpty, { color: colors.textMuted }]}>
            {t('signInToViewChats')}
          </Text>
        ) : showArchived ? (
          archivedSessions.length === 0 ? (
            <Text style={[styles.historyEmpty, { color: colors.textMuted }]}>
              {t('noArchivedChats')}
            </Text>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.historyList}
            >
              {archivedSessions.map((item, idx) =>
                renderSessionRow(item, idx, { prefix: 'arch', isArchivedRow: true })
              )}
            </ScrollView>
          )
        ) : loadingHistory ? (
          <View style={styles.historyList}>
            {Array.from({ length: 7 }).map((_, i) => (
              <View
                key={`skel-${i}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 11,
                  borderRadius: 12,
                  backgroundColor: colors.cardBg,
                }}
              >
                <View
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor: colors.borderLight,
                    opacity: 0.7,
                  }}
                />
                <View
                  style={{
                    height: 12,
                    borderRadius: 6,
                    width: `${60 + ((i * 13) % 28)}%`,
                    backgroundColor: colors.borderLight,
                    opacity: 0.7,
                  }}
                />
              </View>
            ))}
          </View>
        ) : activeSessions.length === 0 ? (
          <Text style={[styles.historyEmpty, { color: colors.textMuted }]}>
            {t('noSavedChats')}
          </Text>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.historyList}
            scrollEventThrottle={16}
            onScroll={({ nativeEvent }) => {
              const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
              if (
                layoutMeasurement.height + contentOffset.y >= contentSize.height - 40 &&
                recentSessions.length > visibleRecentCount
              ) {
                setVisibleRecentCount((c) => c + 15);
              }
            }}
          >
            {lockedSessions.length > 0 ? (
              <View style={styles.sectionBlock}>
                <TouchableOpacity
                  style={[
                    styles.projectRow,
                    {
                      backgroundColor: colors.pillBg,
                      borderColor: colors.suggestionBorder,
                    },
                  ]}
                  activeOpacity={0.78}
                  onPress={() => setLockedSectionExpanded((prev) => !prev)}
                >
                  <Ionicons name="lock-closed" size={14} color={colors.primaryText} />
                  <Text
                    style={[styles.projectRowText, { color: colors.primaryText }]}
                    numberOfLines={1}
                  >
                    {t('lockChat')}
                  </Text>
                  <Text style={[styles.projectCountText, { color: colors.primaryText }]}>
                    {lockedSessions.length}
                  </Text>
                  <Ionicons
                    name={lockedSectionExpanded ? 'chevron-down' : 'chevron-forward'}
                    size={14}
                    color={colors.primaryText}
                  />
                </TouchableOpacity>
                {lockedSectionExpanded
                  ? lockedSessions.map((item, idx) =>
                      renderSessionRow(item, idx, { prefix: 'lock', indented: true })
                    )
                  : null}
              </View>
            ) : null}

            {projectGroups.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={[styles.sectionSubTitle, { color: colors.textSubtle }]}>
                  {t('projects')}
                </Text>
                {projectGroups.map((group) => {
                  const expanded = expandedProjects[group.name] ?? true;
                  return (
                    <View key={group.name} style={styles.projectGroup}>
                      <TouchableOpacity
                        style={[
                          styles.projectRow,
                          {
                            backgroundColor: colors.cardBg,
                            borderColor: colors.cardBorder,
                          },
                        ]}
                        activeOpacity={0.75}
                        onPress={() =>
                          setExpandedProjects((prev) => ({
                            ...prev,
                            [group.name]: !expanded,
                          }))
                        }
                      >
                        <Ionicons name="folder-outline" size={15} color={colors.primaryText} />
                        <Text
                          style={[styles.projectRowText, { color: colors.textDark }]}
                          numberOfLines={1}
                        >
                          {group.name}
                        </Text>
                        <Text style={[styles.projectCountText, { color: colors.textSubtle }]}>
                          {group.items.length}
                        </Text>
                        <Ionicons
                          name={expanded ? 'chevron-down' : 'chevron-forward'}
                          size={14}
                          color={colors.textSubtle}
                        />
                      </TouchableOpacity>
                      {expanded
                        ? group.items.map((item, idx) =>
                            renderSessionRow(item, idx, {
                              prefix: `proj-${group.name}`,
                              indented: true,
                            })
                          )
                        : null}
                    </View>
                  );
                })}
              </View>
            ) : null}

            {pinnedSessions.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={[styles.sectionSubTitle, { color: colors.textSubtle }]}>
                  {t('pinned')}
                </Text>
                {pinnedSessions.map((item, idx) =>
                  renderSessionRow(item, idx, { prefix: 'pin' })
                )}
              </View>
            ) : null}

            {recentSessions.length > 0 ? (
              <View style={styles.sectionBlock}>
                {pinnedSessions.length > 0 || projectGroups.length > 0 ? (
                  <Text style={[styles.sectionSubTitle, { color: colors.textSubtle }]}>
                    {t('recents')}
                  </Text>
                ) : null}
                {recentSessions.slice(0, visibleRecentCount).map((item, idx) =>
                  renderSessionRow(item, idx, { prefix: 'sess' })
                )}
              </View>
            ) : null}
          </ScrollView>
        )}
      </View>

      {/* Bottom Horizontal Icon Bar: Settings, Plan, Profile */}
      <View
        style={[
          styles.bottomIconRow,
          { borderTopColor: colors.borderLight },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.78}
          style={styles.bottomIconOnlyBtn}
          accessibilityRole="button"
          accessibilityLabel={t('settingsBtnLabel')}
          onPress={() => {
            navigation.navigate('profile');
            navigation.closeDrawer();
          }}
        >
          <View
            style={[
              styles.bottomIconTile,
              {
                backgroundColor: colors.pillBg,
                borderColor: colors.suggestionBorder,
              },
            ]}
          >
            <Ionicons name="settings-outline" size={25} color={colors.primaryText} />
          </View>
          <Text
            style={[styles.bottomIconCaption, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {t('settingsBtnLabel')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.78}
          style={styles.bottomIconOnlyBtn}
          accessibilityRole="button"
          accessibilityLabel={t('planBtnLabel')}
          onPress={() => {
            navigation.navigate('plans');
            navigation.closeDrawer();
          }}
        >
          <View
            style={[
              styles.bottomIconTile,
              {
                backgroundColor: colors.pillBg,
                borderColor: colors.suggestionBorder,
              },
            ]}
          >
            <Ionicons name="diamond-outline" size={25} color={colors.primaryText} />
          </View>
          <Text
            style={[styles.bottomIconCaption, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {t('planBtnLabel')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.78}
          style={styles.bottomIconOnlyBtn}
          accessibilityRole="button"
          accessibilityLabel={t('profileWordLabel')}
          onPress={() => setAccountPopupVisible(true)}
        >
          <View
            style={[
              styles.bottomIconTile,
              {
                backgroundColor: colors.pillBg,
                borderColor: colors.suggestionBorder,
              },
            ]}
          >
            <View
              style={[
                styles.bottomAvatarOnly,
                { borderColor: colors.primary },
              ]}
            >
              {avatarUri && !avatarError ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={styles.profileAvatarImage}
                  onError={() => setFailedAvatarUri(avatarUri || null)}
                  accessibilityLabel={`${displayName} profile photo`}
                />
              ) : (
                <Text style={styles.bottomAvatarText}>{avatarLetter}</Text>
              )}
            </View>
          </View>
          <Text
            style={[styles.bottomIconCaption, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {t('profileWordLabel')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Profile Photo Quick Card Modal (Display Name, Email & Log Out) */}
      <Modal
        visible={accountPopupVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setAccountPopupVisible(false)}
      >
        <View style={styles.menuOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setAccountPopupVisible(false)}
          />
          <View
            style={[
              styles.accountPopupCard,
              {
                backgroundColor: colors.cardBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <TouchableOpacity
              onPress={() => setAccountPopupVisible(false)}
              style={[styles.accountPopupClose, { backgroundColor: colors.surfaceBg }]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <View style={styles.accountPopupAvatar}>
              {avatarUri && !avatarError ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={styles.profileAvatarImage}
                  onError={() => setFailedAvatarUri(avatarUri || null)}
                  accessibilityLabel={`${displayName} profile photo`}
                />
              ) : (
                <Text style={styles.accountPopupAvatarText}>{avatarLetter}</Text>
              )}
            </View>

            <Text style={[styles.accountPopupName, { color: colors.textDark }]} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={[styles.accountPopupEmail, { color: colors.textMuted }]} numberOfLines={1}>
              {user?.email || t('guest')}
            </Text>

            <TouchableOpacity
              style={[
                styles.logoutCard,
                styles.accountPopupLogoutBtn,
                colors.isDark && {
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  borderColor: 'rgba(239, 68, 68, 0.35)',
                },
              ]}
              activeOpacity={0.82}
              onPress={() => {
                setAccountPopupVisible(false);
                if (isAuthenticated) {
                  logout();
                }
                navigation.closeDrawer();
                navigation.navigate('login');
              }}
            >
              <Ionicons
                name={isAuthenticated ? 'log-out-outline' : 'log-in-outline'}
                size={17}
                color="#EF4444"
              />
              <Text style={styles.logoutText}>
                {isAuthenticated ? t('logOut').toUpperCase() : t('signIn').toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 3-Dots Chat Action Menu Modal */}
      <Modal
        visible={Boolean(menuSession)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setMenuSession(null)}
      >
        <View style={styles.menuOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuSession(null)} />
          <View
            style={[
              styles.menuCard,
              {
                backgroundColor: colors.cardBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <Text
              style={[styles.menuTitle, { color: colors.textMuted }]}
              numberOfLines={1}
            >
              {menuSession?.title || 'New Chat'}
            </Text>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => menuSession && void handleTogglePin(menuSession)}
              activeOpacity={0.75}
            >
              <MaterialCommunityIcons
                name={menuSession?.isPinned ? 'pin-off-outline' : 'pin-outline'}
                size={18}
                color={colors.textDark}
              />
              <Text style={[styles.menuItemText, { color: colors.textDark }]}>
                {menuSession?.isPinned ? t('unpin') : t('pin')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                if (!menuSession) return;
                const target = menuSession;
                setMenuSession(null);
                setTimeout(() => {
                  setRenameSession(target);
                  setRenameValue(target.title || '');
                }, 120);
              }}
              activeOpacity={0.75}
            >
              <Ionicons name="pencil-outline" size={18} color={colors.textDark} />
              <Text style={[styles.menuItemText, { color: colors.textDark }]}>{t('rename')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => menuSession && void handleShareSession(menuSession)}
              activeOpacity={0.75}
            >
              <Ionicons name="share-outline" size={18} color={colors.textDark} />
              <Text style={[styles.menuItemText, { color: colors.textDark }]}>{t('share')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => menuSession && void handleToggleLock(menuSession)}
              activeOpacity={0.75}
            >
              <Ionicons
                name={menuSession?.isLocked ? 'lock-open-outline' : 'lock-closed-outline'}
                size={18}
                color={colors.textDark}
              />
              <Text style={[styles.menuItemText, { color: colors.textDark }]}>
                {menuSession?.isLocked ? t('unlock') : t('lock')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                if (!menuSession) return;
                const target = menuSession;
                setMenuSession(null);
                setTimeout(() => {
                  setProjectSession(target);
                  setNewProjectName('');
                }, 120);
              }}
              activeOpacity={0.75}
            >
              <Ionicons name="folder-outline" size={18} color={colors.textDark} />
              <Text style={[styles.menuItemText, { color: colors.textDark }]}>
                {t('moveToProject')}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textSubtle} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => menuSession && void handleToggleArchive(menuSession)}
              activeOpacity={0.75}
            >
              <Ionicons name="archive-outline" size={18} color={colors.textDark} />
              <Text style={[styles.menuItemText, { color: colors.textDark }]}>
                {menuSession?.isArchived ? t('unarchive') : t('archive')}
              </Text>
            </TouchableOpacity>

            <View style={[styles.menuDivider, { backgroundColor: colors.borderLight }]} />

            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => menuSession && handleDeleteSession(menuSession)}
              activeOpacity={0.75}
            >
              <Ionicons name="trash-outline" size={18} color="#EF4444" />
              <Text style={[styles.menuItemText, styles.menuDeleteText]}>
                {t('deleteLabel')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Rename Chat Modal */}
      <Modal
        visible={Boolean(renameSession)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setRenameSession(null)}
      >
        <View style={styles.dialogOverlay} onTouchEnd={dismissKeyboardOnOutsideTap}>
          <View
            style={[
              styles.dialogCard,
              {
                backgroundColor: colors.cardBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <Text style={[styles.dialogTitle, { color: colors.textDark }]}>
              {t('renameChatTitle')}
            </Text>
            <TextInput
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder={t('enterChatTitlePlaceholder')}
              placeholderTextColor={colors.textSubtle}
              autoFocus
              style={[
                styles.dialogInput,
                {
                  backgroundColor: colors.surfaceBg,
                  borderColor: colors.borderLight,
                  color: colors.textDark,
                },
              ]}
            />
            <View style={styles.dialogActions}>
              <TouchableOpacity
                onPress={() => setRenameSession(null)}
                style={[styles.dialogCancelBtn, { backgroundColor: colors.surfaceBg }]}
              >
                <Text style={[styles.dialogCancelText, { color: colors.textMuted }]}>
                  {t('cancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleSaveRename()}
                disabled={busyAction || !renameValue.trim()}
                style={[styles.dialogSaveBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.dialogSaveText}>{t('save')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Move to Project Modal */}
      <Modal
        visible={Boolean(projectSession)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setProjectSession(null)}
      >
        <View style={styles.dialogOverlay} onTouchEnd={dismissKeyboardOnOutsideTap}>
          <View
            style={[
              styles.dialogCard,
              {
                backgroundColor: colors.cardBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <Text style={[styles.dialogTitle, { color: colors.textDark }]}>
              {t('moveToProjectTitle')}
            </Text>

            {projectGroups.length > 0 ? (
              <ScrollView style={styles.projectPickerScroll}>
                {projectGroups.map((group) => (
                  <TouchableOpacity
                    key={group.name}
                    onPress={() =>
                      projectSession && void handleAssignProject(projectSession, group.name)
                    }
                    style={[
                      styles.projectPickerRow,
                      {
                        backgroundColor: colors.surfaceBg,
                        borderColor: colors.borderLight,
                      },
                    ]}
                  >
                    <Ionicons name="folder-outline" size={16} color={colors.primaryText} />
                    <Text style={[styles.projectPickerName, { color: colors.textDark }]}>
                      {group.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null}

            {projectSession?.projectName ? (
              <TouchableOpacity
                onPress={() =>
                  projectSession && void handleAssignProject(projectSession, '')
                }
                style={[
                  styles.projectPickerRow,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.borderLight,
                    marginBottom: 10,
                  },
                ]}
              >
                <Ionicons name="close-circle-outline" size={16} color={colors.textMuted} />
                <Text style={[styles.projectPickerName, { color: colors.textMuted }]}>
                  {t('removeFromProject')}
                </Text>
              </TouchableOpacity>
            ) : null}

            <TextInput
              value={newProjectName}
              onChangeText={setNewProjectName}
              placeholder={t('newProjectPlaceholder')}
              placeholderTextColor={colors.textSubtle}
              style={[
                styles.dialogInput,
                {
                  backgroundColor: colors.surfaceBg,
                  borderColor: colors.borderLight,
                  color: colors.textDark,
                },
              ]}
            />
            <View style={styles.dialogActions}>
              <TouchableOpacity
                onPress={() => setProjectSession(null)}
                style={[styles.dialogCancelBtn, { backgroundColor: colors.surfaceBg }]}
              >
                <Text style={[styles.dialogCancelText, { color: colors.textMuted }]}>
                  {t('cancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  projectSession &&
                  newProjectName.trim() &&
                  void handleAssignProject(projectSession, newProjectName)
                }
                disabled={busyAction || !newProjectName.trim()}
                style={[styles.dialogSaveBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.dialogSaveText}>{t('moveBtn')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 4-Digit Chat Lock PIN Modal (Create or Verify) */}
      <Modal
        visible={Boolean(pinModal)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPinModal(null)}
      >
        <View style={styles.dialogOverlay} onTouchEnd={dismissKeyboardOnOutsideTap}>
          <View
            style={[
              styles.dialogCard,
              {
                backgroundColor: colors.cardBg,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <View style={styles.pinHeaderRow}>
              <View style={[styles.pinIconBadge, { backgroundColor: colors.pillBg }]}>
                <Ionicons name="lock-closed" size={18} color={colors.primaryText} />
              </View>
              <Text style={[styles.dialogTitle, styles.pinTitleText, { color: colors.textDark }]}>
                {pinModal?.mode === 'create'
                  ? t('createPinTitle')
                  : t('enterPinTitle')}
              </Text>
            </View>

            <Text style={[styles.pinSubtitle, { color: colors.textMuted }]}>
              {pinModal?.mode === 'create'
                ? t('createPinDesc')
                : pinModal?.intent === 'unlock'
                  ? `${t('enterPinUnlockPrefix')} "${pinModal.session.title || t('newChat')}".`
                  : `${t('enterPinOpenPrefix')} "${pinModal?.session.title || t('newChat')}".`}
            </Text>

            <TextInput
              value={pinInput}
              onChangeText={(txt) => {
                setPinInput(txt.replace(/[^0-9]/g, '').slice(0, 4));
                if (pinError) setPinError('');
              }}
              placeholder={t('enterPinPlaceholder')}
              placeholderTextColor={colors.textSubtle}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              autoFocus
              style={[
                styles.dialogInput,
                styles.pinInput,
                {
                  backgroundColor: colors.surfaceBg,
                  borderColor: colors.borderLight,
                  color: colors.textDark,
                },
              ]}
            />

            {pinModal?.mode === 'create' ? (
              <TextInput
                value={confirmPinInput}
                onChangeText={(txt) => {
                  setConfirmPinInput(txt.replace(/[^0-9]/g, '').slice(0, 4));
                  if (pinError) setPinError('');
                }}
                placeholder={t('confirmPinPlaceholder')}
                placeholderTextColor={colors.textSubtle}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={4}
                style={[
                  styles.dialogInput,
                  styles.pinInput,
                  {
                    backgroundColor: colors.surfaceBg,
                    borderColor: colors.borderLight,
                    color: colors.textDark,
                  },
                ]}
              />
            ) : null}

            {pinError ? <Text style={styles.pinErrorText}>{pinError}</Text> : null}

            <View style={styles.dialogActions}>
              <TouchableOpacity
                onPress={() => setPinModal(null)}
                style={[styles.dialogCancelBtn, { backgroundColor: colors.surfaceBg }]}
              >
                <Text style={[styles.dialogCancelText, { color: colors.textMuted }]}>
                  {t('cancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleSubmitPinModal()}
                disabled={busyAction}
                style={[styles.dialogSaveBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.dialogSaveText}>
                  {busyAction
                    ? t('checkingBtn')
                    : pinModal?.mode === 'create'
                      ? t('saveAndLockBtn')
                      : pinModal?.intent === 'unlock'
                        ? t('unlockBtn')
                        : t('openChatBtn')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    gap: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 4,
  },
  brandLogo: {
    width: 42,
    height: 42,
  },
  brandWordmark: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  brandTitle: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 0.4,
  },
  brandTm: {
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: '800',
    marginTop: 1,
    marginLeft: 1.5,
  },
  switcherTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F6FA',
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  switcherBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  switcherBtnActive: {
    backgroundColor: '#8B3DFF',
  },
  switcherText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.3,
  },
  switcherTextActive: {
    color: '#FFFFFF',
  },
  navList: {
    gap: 10,
  },
  historySection: {
    flex: 1,
    marginTop: 14,
    marginBottom: 10,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  historyTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: '#64748B',
  },
  historyEmpty: {
    fontSize: 12,
    color: '#64748B',
    paddingHorizontal: 6,
    paddingTop: 4,
  },
  historyList: {
    gap: 8,
    paddingBottom: 8,
  },
  historyHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerMiniBtn: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionBlock: {
    gap: 6,
  },
  sectionSubTitle: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 6,
    marginTop: 2,
  },
  projectGroup: {
    gap: 5,
  },
  projectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
  },
  projectRowText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  projectCountText: {
    fontSize: 11,
    fontWeight: '600',
  },
  projectChildItem: {
    marginLeft: 12,
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
  },
  historyItemMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dotsBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  historyItemText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1E293B',
  },
  navCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    gap: 12,
    borderWidth: 1,
  },
  navCardActive: {
    backgroundColor: '#F0EBFF',
    borderColor: '#D9CCFF',
  },
  navCardInactive: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(203, 213, 225, 0.6)',
  },
  navIconBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#8B3DFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLogoWrap: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  navLabelActive: {
    color: '#6D28D9',
  },
  navLabelInactive: {
    color: '#475569',
  },
  bottomIconRow: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 12,
    paddingBottom: 18,
    marginBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bottomIconOnlyBtn: {
    minWidth: 64,
    paddingVertical: 4,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  bottomIconTile: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomIconCaption: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  bottomAvatarOnly: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#7C3AED',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  bottomAvatarText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  profileAvatarImage: {
    width: '100%',
    height: '100%',
  },
  logoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFBFB',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingVertical: 11,
    borderRadius: 14,
  },
  logoutText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#EF4444',
    letterSpacing: 0.5,
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  menuCard: {
    width: '100%',
    maxWidth: 300,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 20,
    elevation: 12,
  },
  menuTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
  },
  menuItemText: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
  },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 10,
  },
  menuDeleteText: {
    color: '#EF4444',
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 12,
  },
  dialogInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 14,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  dialogCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  dialogCancelText: {
    fontSize: 13,
    fontWeight: '700',
  },
  dialogSaveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  dialogSaveText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  projectPickerScroll: {
    maxHeight: 160,
    marginBottom: 10,
  },
  projectPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 6,
  },
  projectPickerName: {
    fontSize: 14,
    fontWeight: '600',
  },
  pinHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  pinIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinTitleText: {
    marginBottom: 0,
  },
  pinSubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 14,
  },
  pinInput: {
    letterSpacing: 6,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  pinErrorText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#EF4444',
    marginTop: -6,
    marginBottom: 10,
  },
  accountPopupCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.22,
    shadowRadius: 22,
    elevation: 12,
  },
  accountPopupClose: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountPopupAvatar: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 12,
  },
  accountPopupAvatarText: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  accountPopupName: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 4,
  },
  accountPopupEmail: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 18,
  },
  accountPopupLogoutBtn: {
    width: '100%',
  },
});
