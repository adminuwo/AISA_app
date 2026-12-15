import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { AppTextInput } from './AppTextInput';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  UserMemoryItem,
  addUserMemory,
  clearUserMemories,
  deleteUserMemory,
  getUserMemories,
  updatePersonalizations,
} from '../services/userWorkspaceApi';

export function SavedMemoriesSettingsCard() {
  const { user, isAuthenticated, updateLocalUser } = useAuth();
  const { language } = useLanguage();
  const isHindi = language?.name === 'Hindi';
  const { colors } = useTheme();

  const [memoryEnabledOverride, setMemoryEnabledOverride] = useState<boolean | null>(null);
  const [referenceOverride, setReferenceOverride] = useState<boolean | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [memories, setMemories] = useState<UserMemoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newMemoryText, setNewMemoryText] = useState('');

  const memoryEnabled =
    memoryEnabledOverride ?? user?.personalizations?.memoryEnabled !== false;
  const referenceChatHistory =
    referenceOverride ?? user?.personalizations?.referenceChatHistory !== false;

  const loadMemories = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const res = await getUserMemories();
      setMemories(res.memories);
      setMemoryEnabledOverride(res.memoryEnabled);
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let mounted = true;
    getUserMemories()
      .then((res) => {
        if (!mounted) return;
        setMemories(res.memories);
        setMemoryEnabledOverride(res.memoryEnabled);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isAuthenticated]);

  const handleToggleMemoryEnabled = async (nextVal: boolean) => {
    setMemoryEnabledOverride(nextVal);
    updateLocalUser({
      personalizations: {
        ...(user?.personalizations || {}),
        memoryEnabled: nextVal,
      },
    });
    if (isAuthenticated) {
      try {
        await updatePersonalizations({ memoryEnabled: nextVal });
      } catch {
        // Non-blocking sync
      }
    }
  };

  const handleToggleReferenceChatHistory = async (nextVal: boolean) => {
    setReferenceOverride(nextVal);
    updateLocalUser({
      personalizations: {
        ...(user?.personalizations || {}),
        referenceChatHistory: nextVal,
      },
    });
    if (isAuthenticated) {
      try {
        await updatePersonalizations({ referenceChatHistory: nextVal });
      } catch {
        // Non-blocking sync
      }
    }
  };

  const handleToggleExpanded = () => {
    setExpanded((prev) => {
      const next = !prev;
      if (next && isAuthenticated) {
        void loadMemories();
      }
      return next;
    });
  };

  const handleAddMemory = async () => {
    const cleaned = newMemoryText.trim();
    if (!cleaned || !isAuthenticated || saving) return;
    setSaving(true);
    try {
      const updated = await addUserMemory(cleaned);
      setMemories(updated);
      setNewMemoryText('');
    } catch (err) {
      Alert.alert(
        'Could Not Save Memory',
        err instanceof Error ? err.message : 'Failed to save memory.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMemory = async (memoryId: string) => {
    if (!isAuthenticated) return;
    try {
      const updated = await deleteUserMemory(memoryId);
      setMemories(updated);
    } catch (err) {
      Alert.alert(
        'Delete Failed',
        err instanceof Error ? err.message : 'Failed to delete memory.'
      );
    }
  };

  const handleClearAll = () => {
    if (!isAuthenticated || memories.length === 0) return;
    Alert.alert(
      'Clear All Memories?',
      'This will permanently delete all facts AISA™ remembered across your chats.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            try {
              const updated = await clearUserMemories();
              setMemories(updated);
            } catch (err) {
              Alert.alert(
                'Clear Failed',
                err instanceof Error ? err.message : 'Failed to clear memories.'
              );
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* Long-Term Memory Toggle */}
      <View style={styles.toggleRow}>
        <View style={styles.flex}>
          <Text style={[styles.rowTitle, { color: colors.textDark }]}>
            {isHindi ? 'दीर्घकालिक मेमोरी (क्रॉस-चैट)' : 'Long-Term Memory (Cross-Chat)'}
          </Text>
          <Text style={[styles.rowSub, { color: colors.textMuted }]}>
            {isHindi ? 'विभिन्न चैट में साझा किए गए मुख्य तथ्य याद रखें' : 'Remember key facts you share across different chats'}
          </Text>
        </View>
        <Switch
          value={memoryEnabled}
          onValueChange={handleToggleMemoryEnabled}
          trackColor={{ false: '#CBD5E1', true: '#A78BFA' }}
          thumbColor={memoryEnabled ? colors.primary : '#F8FAFC'}
        />
      </View>

      {/* {isHindi ? 'पिछली चैट का संदर्भ लें' : 'Reference Past Chats'} Toggle */}
      <View
        style={[
          styles.toggleRow,
          styles.innerDivider,
          { borderTopColor: colors.borderLight },
        ]}
      >
        <View style={styles.flex}>
          <Text style={[styles.rowTitle, { color: colors.textDark }]}>
            {isHindi ? 'पिछली चैट का संदर्भ लें' : 'Reference Past Chats'}
          </Text>
          <Text style={[styles.rowSub, { color: colors.textMuted }]}>
            {isHindi ? 'अपनी अनलॉक की गई पिछली चैट के विवरण याद रखें' : 'Recall earlier details across your unlocked past chats'}
          </Text>
        </View>
        <Switch
          value={memoryEnabled && referenceChatHistory}
          onValueChange={handleToggleReferenceChatHistory}
          disabled={!memoryEnabled}
          trackColor={{ false: '#CBD5E1', true: '#A78BFA' }}
          thumbColor={
            memoryEnabled && referenceChatHistory ? colors.primary : '#F8FAFC'
          }
        />
      </View>

      {/* {isHindi ? 'सहेजी गई मेमोरी प्रबंधित करें' : 'Manage Saved Memories'} Accordion Trigger */}
      <TouchableOpacity
        onPress={handleToggleExpanded}
        activeOpacity={0.8}
        style={[
          styles.manageBtn,
          {
            backgroundColor: colors.surfaceBg,
            borderColor: colors.borderLight,
          },
        ]}
      >
        <View style={styles.manageLeft}>
          <Ionicons name="sparkles-outline" size={16} color={colors.primaryText} />
          <Text
            style={[styles.manageBtnText, { color: colors.textDark }]}
            numberOfLines={1}
          >
            {isHindi ? 'सहेजी गई मेमोरी प्रबंधित करें' : 'Manage Saved Memories'}
          </Text>
          {isAuthenticated ? (
            <View style={[styles.countPill, { backgroundColor: colors.pillBg }]}>
              <Text style={[styles.countText, { color: colors.primaryText }]}>
                {memories.length}
              </Text>
            </View>
          ) : null}
        </View>
        <Ionicons
          name={expanded ? 'chevron-down' : 'chevron-forward'}
          size={16}
          color={colors.textSubtle}
        />
      </TouchableOpacity>

      {/* Expanded Saved Memories Panel */}
      {expanded ? (
        <View
          style={[
            styles.panel,
            {
              backgroundColor: colors.surfaceBg,
              borderColor: colors.borderLight,
            },
          ]}
        >
          {!isAuthenticated ? (
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              Sign in to view and manage your saved cross-chat memories.
            </Text>
          ) : (
            <>
              <View style={styles.addRow}>
                <AppTextInput
                  value={newMemoryText}
                  onChangeText={setNewMemoryText}
                  maxLength={300}
                  placeholder="Add a fact to remember (e.g., I know MERN)"
                  placeholderTextColor={colors.textSubtle}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleAddMemory()}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: colors.borderLight,
                      color: colors.textDark,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={() => void handleAddMemory()}
                  disabled={!newMemoryText.trim() || saving}
                  activeOpacity={0.85}
                  style={{ opacity: !newMemoryText.trim() || saving ? 0.5 : 1 }}
                >
                  <LinearGradient
                    colors={[colors.primary, '#7C3AED']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.addBtn}
                  >
                    {saving ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="add" size={15} color="#FFFFFF" />
                        <Text style={styles.addBtnText}>Add</Text>
                      </>
                    )}
                  </LinearGradient>
                </TouchableOpacity>
              </View>

              {loading ? (
                <View style={styles.loadingWrap}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    Loading saved memories...
                  </Text>
                </View>
              ) : memories.length === 0 ? (
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No memories saved yet. Tell AISA™ something like &ldquo;Remember my project code is APOLLO-99&rdquo; in any chat, or add one above.
                </Text>
              ) : (
                <>
                  <View style={styles.memoryList}>
                    {memories.map((mem) => (
                      <View
                        key={mem.id}
                        style={[
                          styles.memoryItem,
                          {
                            backgroundColor: colors.inputBg,
                            borderColor: colors.borderLight,
                          },
                        ]}
                      >
                        <View style={styles.flex}>
                          <Text
                            style={[styles.memoryText, { color: colors.textDark }]}
                          >
                            {mem.content}
                          </Text>
                          <View style={styles.metaRow}>
                            <View
                              style={[
                                styles.sourceBadge,
                                { backgroundColor: colors.pillBg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.sourceBadgeText,
                                  { color: colors.primaryText },
                                ]}
                              >
                                {mem.source === 'manual' ? 'MANUAL' : 'AUTO'}
                              </Text>
                            </View>
                            {mem.category && mem.category !== 'general' ? (
                              <Text
                                style={[
                                  styles.categoryText,
                                  { color: colors.textSubtle },
                                ]}
                              >
                                {mem.category}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                        <TouchableOpacity
                          onPress={() => void handleDeleteMemory(mem.id)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={styles.deleteIconBtn}
                          accessibilityLabel="Delete memory"
                        >
                          <Ionicons name="trash-outline" size={16} color="#EF4444" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>

                  <View style={styles.clearRow}>
                    <TouchableOpacity
                      onPress={handleClearAll}
                      style={styles.clearBtn}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="trash-outline" size={13} color="#EF4444" />
                      <Text style={styles.clearBtnText}>Clear All Memories</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 10,
  },
  flex: {
    flex: 1,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  innerDivider: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
  manageBtn: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  manageLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  manageBtnText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  countPill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countText: {
    fontSize: 11,
    fontWeight: '700',
  },
  panel: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    gap: 10,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12.5,
  },
  addBtn: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  emptyText: {
    fontSize: 12,
    lineHeight: 17,
  },
  memoryList: {
    gap: 8,
  },
  memoryItem: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  memoryText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 5,
  },
  sourceBadge: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  sourceBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  categoryText: {
    fontSize: 10.5,
    textTransform: 'capitalize',
  },
  deleteIconBtn: {
    padding: 4,
  },
  clearRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  clearBtnText: {
    color: '#EF4444',
    fontSize: 11.5,
    fontWeight: '700',
  },
});
