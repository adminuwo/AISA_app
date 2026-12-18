import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { TranslationStrings } from '../constants/i18n';
import {
  HorizontalSlideBar,
  useHorizontalSlideBar,
} from '../components/HorizontalSlideBar';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ThemePalette, useTheme } from '../context/ThemeContext';
import {
  deleteAllNotifications as apiDeleteAllNotifications,
  deleteNotification as apiDeleteNotification,
  getNotifications as apiGetNotifications,
  markNotificationRead as apiMarkNotificationRead,
} from '../services/userWorkspaceApi';

type NotificationCategory = 'All' | 'Alerts' | 'Agents' | 'Marketplace' | 'System';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  titleKey?: keyof TranslationStrings;
  bodyKey?: keyof TranslationStrings;
  timeKey?: keyof TranslationStrings;
  category: Exclude<NotificationCategory, 'All'>;
  read: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  iconBg: string;
  iconColor: string;
}

const FILTERS: NotificationCategory[] = [
  'All',
  'Alerts',
  'Agents',
  'Marketplace',
  'System',
];

const FILTER_LABEL_KEYS: Record<NotificationCategory, keyof TranslationStrings> = {
  All: 'allFilter',
  Alerts: 'notifFilterAlerts',
  Agents: 'notifFilterAgents',
  Marketplace: 'notifFilterMarketplace',
  System: 'notifFilterSystem',
};

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: '1',
    title: 'Welcome to AI Mall™',
    body: 'Explore autonomous AI Agents and marketplace tools for your workflow.',
    time: 'Just now',
    titleKey: 'notifWelcomeTitle',
    bodyKey: 'notifWelcomeBody',
    timeKey: 'notifJustNow',
    category: 'System',
    read: false,
    icon: 'sparkles-outline',
    iconBg: '#DCFCE7',
    iconColor: '#10B981',
  },
  {
    id: '2',
    title: 'AI Agents Marketplace Live',
    body: 'New AI Legal, Social Agent, and Financial Forecaster agents are now available to try.',
    time: '1h ago',
    titleKey: 'notifMarketTitle',
    bodyKey: 'notifMarketBody',
    timeKey: 'notif1hAgo',
    category: 'Marketplace',
    read: false,
    icon: 'bag-outline',
    iconBg: '#E0E7FF',
    iconColor: '#3B82F6',
  },
  {
    id: '3',
    title: 'Workspace Active',
    body: 'Your AI Mall workspace is fully connected and ready for automated execution.',
    time: '2h ago',
    titleKey: 'notifWorkspaceTitle',
    bodyKey: 'notifWorkspaceBody',
    timeKey: 'notif2hAgo',
    category: 'Alerts',
    read: false,
    icon: 'warning-outline',
    iconBg: '#FEF3C7',
    iconColor: '#F59E0B',
  },
  {
    id: '4',
    title: 'Autonomous Multi-Agent Collaboration',
    body: 'You can now assign background pipelines directly to specialized agents.',
    time: 'Yesterday',
    titleKey: 'notifCollabTitle',
    bodyKey: 'notifCollabBody',
    timeKey: 'notifYesterday',
    category: 'Agents',
    read: true,
    icon: 'hardware-chip-outline',
    iconBg: '#F3E8FF',
    iconColor: '#9333EA',
  },
];

function getNotificationBadgeStyle(
  category: Exclude<NotificationCategory, 'All'>,
  colors: ThemePalette
): { iconBg: string; iconColor: string } {
  switch (category) {
    case 'Marketplace':
      return {
        iconBg: colors.isDark ? 'rgba(59, 130, 246, 0.2)' : '#E0E7FF',
        iconColor: colors.isDark ? '#60A5FA' : '#3B82F6',
      };
    case 'Alerts':
      return {
        iconBg: colors.isDark ? 'rgba(245, 158, 11, 0.2)' : '#FEF3C7',
        iconColor: colors.isDark ? '#FBBF24' : '#F59E0B',
      };
    case 'Agents':
      return {
        iconBg: colors.isDark ? 'rgba(168, 85, 247, 0.22)' : '#F3E8FF',
        iconColor: colors.isDark ? '#C084FC' : '#9333EA',
      };
    case 'System':
    default:
      return {
        iconBg: colors.pillBg,
        iconColor: colors.primaryText,
      };
  }
}

/**
 * AI Mall Notifications screen with category filters, unread indicators,
 * mark-all-read action, and per-item deletion.
 */
export default function NotificationsScreen() {
  const { isAuthenticated } = useAuth();
  const { colors } = useTheme();
  const { t } = useLanguage();
  const filterListRef = useRef<FlatList<NotificationCategory> | null>(null);
  const { scrollProps: filterScrollProps, slideBarProps: filterSlideBarProps } =
    useHorizontalSlideBar((offsetX) => {
      filterListRef.current?.scrollToOffset({ offset: offsetX, animated: false });
    });
  const [selectedFilter, setSelectedFilter] =
    useState<NotificationCategory>('All');
  const [items, setItems] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [refreshing, setRefreshing] = useState(false);

  const loadNotifications = useCallback(
    async (isRefresh = false) => {
      if (!isAuthenticated) return;
      try {
        if (isRefresh) setRefreshing(true);
        const list = await apiGetNotifications();
        if (list.length > 0) {
          setItems(
            list.map((n, idx) => ({
              id: n._id || n.id || `notif-${idx}`,
              title: n.title || 'Notification',
              body: n.message || n.body || '',
              time: n.createdAt ? new Date(n.createdAt).toLocaleDateString() : 'Recent',
              category:
                n.category === 'Alerts' ||
                n.category === 'Agents' ||
                n.category === 'Marketplace' ||
                n.category === 'System'
                  ? n.category
                  : 'System',
              read: Boolean(n.read ?? n.isRead),
              icon: 'notifications-outline',
              iconBg: '#EFEAFE',
              iconColor: '#6D4AFF',
            }))
          );
        }
      } catch {
        // Keep fallback notifications if endpoint requires auth/network
      } finally {
        setRefreshing(false);
      }
    },
    [isAuthenticated]
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void loadNotifications(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadNotifications]);

  const filteredItems = useMemo(() => {
    if (selectedFilter === 'All') return items;
    return items.filter((item) => item.category === selectedFilter);
  }, [items, selectedFilter]);

  const handleMarkAllRead = () => {
    const unreadIds = items.filter((i) => !i.read).map((i) => i.id);
    setItems((prev) => prev.map((item) => ({ ...item, read: true })));
    if (isAuthenticated) {
      unreadIds.forEach((id) => {
        void apiMarkNotificationRead(id).catch(() => {});
      });
    }
  };

  const handleMarkOneRead = (id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, read: true } : item))
    );
    if (isAuthenticated) {
      void apiMarkNotificationRead(id).catch(() => {});
    }
  };

  const handleDelete = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    if (isAuthenticated) {
      void apiDeleteNotification(id).catch(() => {});
    }
  };

  const handleDeleteAll = () => {
    if (items.length === 0) return;
    Alert.alert(
      t('notifDeleteAllTitle'),
      t('notifDeleteAllMsg'),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('notifDeleteAllBtn'),
          style: 'destructive',
          onPress: () => {
            const existingIds = items.map((i) => i.id);
            setItems([]);
            if (isAuthenticated) {
              void apiDeleteAllNotifications().catch(() => {
                existingIds.forEach((id) => {
                  void apiDeleteNotification(id).catch(() => {});
                });
              });
            }
          },
        },
      ]
    );
  };

  return (
    <LinearGradient
      colors={[colors.bgTop, colors.bgMid, colors.bgBottom]}
      locations={[0, 0.55, 1]}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerSideLeft}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={[styles.headerBtn, { backgroundColor: colors.backBtnBg }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={22} color={colors.textDark} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.headerTitle, { color: colors.textDark }]}>
            {t('notifications')}
          </Text>

          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={handleMarkAllRead}
              disabled={items.length === 0}
              style={styles.headerBtn}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
            >
              <Ionicons
                name="checkmark-done-outline"
                size={22}
                color={items.length === 0 ? colors.textSubtle : colors.primary}
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleDeleteAll}
              disabled={items.length === 0}
              style={styles.headerBtn}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Delete all notifications"
            >
              <Ionicons
                name="trash-outline"
                size={20}
                color={items.length === 0 ? colors.textSubtle : '#EF4444'}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Filter Pills */}
        <View style={styles.filterContainer}>
          <FlatList
            ref={filterListRef}
            data={FILTERS}
            horizontal
            showsHorizontalScrollIndicator={false}
            {...filterScrollProps}
            keyExtractor={(item) => item}
            contentContainerStyle={styles.filterRow}
            renderItem={({ item }) => {
              const active = selectedFilter === item;
              return (
                <TouchableOpacity
                  onPress={() => setSelectedFilter(item)}
                  style={[
                    styles.filterPill,
                    { backgroundColor: active ? colors.primary : colors.pillBg },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: active ? '#FFFFFF' : colors.primaryText },
                    ]}
                  >
                    {t(FILTER_LABEL_KEYS[item])}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
          <HorizontalSlideBar
            {...filterSlideBarProps}
            style={{ marginHorizontal: 16, marginTop: 4 }}
          />
        </View>

        {/* Notifications List */}
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadNotifications(true)}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons
                name="notifications-off-outline"
                size={36}
                color={colors.textSubtle}
              />
              <Text style={[styles.emptyTitle, { color: colors.textDark }]}>
                {t('notifEmptyTitle')}
              </Text>
              <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                {t('notifEmptyCaughtUpPrefix')} {t(FILTER_LABEL_KEYS[selectedFilter])}.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const badgeStyle = getNotificationBadgeStyle(item.category, colors);
            return (
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => handleMarkOneRead(item.id)}
                style={[
                  styles.card,
                  {
                    backgroundColor: !item.read
                      ? colors.isDark
                        ? colors.surfaceBg
                        : colors.pillBg
                      : colors.cardBg,
                    borderColor: !item.read
                      ? colors.suggestionBorder
                      : colors.cardBorder,
                  },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: badgeStyle.iconBg }]}>
                  <Ionicons name={item.icon} size={20} color={badgeStyle.iconColor} />
                </View>

                <View style={styles.cardBody}>
                  <View style={styles.cardTopRow}>
                    <Text
                      style={[styles.cardTitle, { color: colors.textDark }]}
                      numberOfLines={1}
                    >
                      {item.titleKey ? t(item.titleKey) : item.title}
                    </Text>
                    {!item.read && (
                      <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} />
                    )}
                  </View>

                  <Text
                    style={[styles.cardDesc, { color: colors.textMuted }]}
                    numberOfLines={2}
                  >
                    {item.bodyKey ? t(item.bodyKey) : item.body}
                  </Text>

                  <View style={styles.cardFooter}>
                    <Text style={[styles.cardTime, { color: colors.textSubtle }]}>
                      {item.timeKey ? t(item.timeKey) : item.time}
                    </Text>
                    <TouchableOpacity
                      onPress={() => handleDelete(item.id)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${item.title}`}
                    >
                      <Ionicons name="trash-outline" size={17} color="#EF4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerSideLeft: {
    width: 76,
    alignItems: 'flex-start',
  },
  headerActions: {
    width: 76,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
  },
  filterContainer: {
    paddingBottom: 8,
  },
  filterRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#EFEAFE',
  },
  filterPillActive: {
    backgroundColor: '#6D4AFF',
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4B4466',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 12,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.12)',
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardUnread: {
    backgroundColor: '#F5F3FF',
    borderColor: 'rgba(124, 58, 237, 0.18)',
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  cardBody: {
    flex: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6D4AFF',
  },
  cardDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: '#4B5563',
    marginTop: 4,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  cardTime: {
    fontSize: 12,
    color: '#6B7280',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#374151',
  },
  emptySub: {
    fontSize: 13,
    color: '#6B7280',
  },
});

