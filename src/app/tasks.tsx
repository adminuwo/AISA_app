import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AppTextInput as TextInput } from '../components/AppTextInput';
import { useLanguage } from '../context/LanguageContext';
import { telemetry } from '../services/firebaseTelemetry';
import {
  completeReminder,
  createPersonalTask,
  createReminder,
  deletePersonalTask,
  deleteReminder,
  getPersonalTasks,
  getReminders,
  getUpcomingReminders,
  PersonalTaskItem,
  ReminderItem,
  updatePersonalTask,
} from '../services/userWorkspaceApi';

/**
 * Cross-platform Reminders & Personal Assistant Tasks screen
 * wired to /api/reminders and /api/personal-assistant.
 */
export default function TasksScreen() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'reminders' | 'tasks'>('reminders');
  const [upcomingOnly, setUpcomingOnly] = useState(false);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [tasks, setTasks] = useState<PersonalTaskItem[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);

        if (tab === 'reminders') {
          const data = upcomingOnly
            ? await getUpcomingReminders()
            : await getReminders();
          setReminders(data);
        } else {
          const data = await getPersonalTasks();
          setTasks(data);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load items.';
        Alert.alert('Notice', msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tab, upcomingOnly]
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void loadData(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  const handleAdd = async () => {
    const title = newTitle.trim();
    if (!title) return;
    try {
      if (tab === 'reminders') {
        const created = await createReminder({ title });
        setReminders((prev) => [created, ...prev]);
        telemetry.trackTaskOrReminderCreated('reminder');
      } else {
        const created = await createPersonalTask({ title });
        setTasks((prev) => [created, ...prev]);
        telemetry.trackTaskOrReminderCreated('task');
      }
      setNewTitle('');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not create item.';
      Alert.alert('Error', msg);
    }
  };

  const handleToggleReminder = async (item: ReminderItem) => {
    const id = item._id || item.id;
    if (!id) return;
    try {
      await completeReminder(id);
      setReminders((prev) =>
        prev.map((r) =>
          (r._id || r.id) === id ? { ...r, completed: true, isCompleted: true } : r
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed.';
      Alert.alert('Error', msg);
    }
  };

  const handleDeleteReminder = async (id: string) => {
    try {
      await deleteReminder(id);
      setReminders((prev) => prev.filter((r) => (r._id || r.id) !== id));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Delete failed.';
      Alert.alert('Error', msg);
    }
  };

  const handleToggleTask = async (item: PersonalTaskItem) => {
    const id = item._id || item.id;
    if (!id) return;
    const nextDone = !item.completed;
    try {
      await updatePersonalTask(id, { completed: nextDone });
      setTasks((prev) =>
        prev.map((t) =>
          (t._id || t.id) === id ? { ...t, completed: nextDone } : t
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Update failed.';
      Alert.alert('Error', msg);
    }
  };

  const handleDeleteTask = async (id: string) => {
    try {
      await deletePersonalTask(id);
      setTasks((prev) => prev.filter((t) => (t._id || t.id) !== id));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Delete failed.';
      Alert.alert('Error', msg);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('tasksReminders')}</Text>
        <View style={styles.backBtn} />
      </View>

      <View style={styles.tabRow}>
        <TouchableOpacity
          onPress={() => setTab('reminders')}
          style={[styles.tabPill, tab === 'reminders' && styles.tabPillActive]}
        >
          <Text
            style={[
              styles.tabText,
              tab === 'reminders' && styles.tabTextActive,
            ]}
          >
            {t('remindersTab')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setTab('tasks')}
          style={[styles.tabPill, tab === 'tasks' && styles.tabPillActive]}
        >
          <Text
            style={[styles.tabText, tab === 'tasks' && styles.tabTextActive]}
          >
            {t('personalTasksTab')}
          </Text>
        </TouchableOpacity>

        {tab === 'reminders' && (
          <TouchableOpacity
            onPress={() => setUpcomingOnly((prev) => !prev)}
            style={[styles.filterPill, upcomingOnly && styles.filterPillActive]}
          >
            <Text
              style={[
                styles.filterText,
                upcomingOnly && styles.filterTextActive,
              ]}
            >
              {t('upcomingTab')}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.addRow}>
        <TextInput
          value={newTitle}
          onChangeText={setNewTitle}
          placeholder={
            tab === 'reminders'
              ? t('addReminderPlaceholder')
              : t('addTaskPlaceholder')
          }
          placeholderTextColor="#94A3B8"
          style={styles.input}
          onSubmitEditing={handleAdd}
        />
        <TouchableOpacity onPress={handleAdd} style={styles.addBtn}>
          <Ionicons name="add" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator
          size="large"
          color="#6D4AFF"
          style={{ marginTop: 40 }}
        />
      ) : tab === 'reminders' ? (
        <FlatList
          data={reminders}
          keyExtractor={(item, idx) => item._id || item.id || `rem-${idx}`}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
            />
          }
          ListEmptyComponent={
            <Text style={styles.emptyText}>{t('noReminders')}</Text>
          }
          renderItem={({ item }) => {
            const id = item._id || item.id || '';
            const done = Boolean(item.completed ?? item.isCompleted);
            return (
              <View style={styles.card}>
                <TouchableOpacity
                  onPress={() => handleToggleReminder(item)}
                  style={styles.cardLeft}
                >
                  <Ionicons
                    name={done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={done ? '#10B981' : '#6D4AFF'}
                  />
                  <Text style={[styles.cardTitle, done && styles.doneText]}>
                    {item.title}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDeleteReminder(id)}>
                  <Ionicons name="trash-outline" size={18} color="#EF4444" />
                </TouchableOpacity>
              </View>
            );
          }}
        />
      ) : (
        <FlatList
          data={tasks}
          keyExtractor={(item, idx) => item._id || item.id || `task-${idx}`}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
            />
          }
          ListEmptyComponent={
            <Text style={styles.emptyText}>{t('noTasks')}</Text>
          }
          renderItem={({ item }) => {
            const id = item._id || item.id || '';
            const done = Boolean(item.completed);
            return (
              <View style={styles.card}>
                <TouchableOpacity
                  onPress={() => handleToggleTask(item)}
                  style={styles.cardLeft}
                >
                  <Ionicons
                    name={done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={done ? '#10B981' : '#6D4AFF'}
                  />
                  <Text style={[styles.cardTitle, done && styles.doneText]}>
                    {item.title}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDeleteTask(id)}>
                  <Ionicons name="trash-outline" size={18} color="#EF4444" />
                </TouchableOpacity>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FAF9FF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 12,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#EFEAFE',
  },
  tabPillActive: {
    backgroundColor: '#6D4AFF',
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#4B4466',
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  filterPill: {
    marginLeft: 'auto',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  filterPillActive: {
    borderColor: '#6D4AFF',
    backgroundColor: '#F3EEFF',
  },
  filterText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  filterTextActive: {
    color: '#6D4AFF',
  },
  addRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 12,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontSize: 14,
    color: '#0F172A',
  },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#6D4AFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cardTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: '#0F172A',
  },
  doneText: {
    textDecorationLine: 'line-through',
    color: '#94A3B8',
  },
  emptyText: {
    textAlign: 'center',
    color: '#64748B',
    fontSize: 14,
    marginTop: 40,
  },
});

