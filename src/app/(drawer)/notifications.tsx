import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  FirestoreDate,
  NotificationType,
  TechnicianNotification,
  useNotifications,
} from '../../context/notifications';

const COLORS = {
  bg: '#0b0b0f',
  panel: '#0d0d12',
  border: '#282830',
  text: '#ffffff',
  muted: '#8f929d',
  orange: '#ff7100',
  success: '#22c55e',
  warning: '#f59e0b',
};

const TYPE_COLOR: Record<NotificationType, string> = {
  info: '#aaaaaa',
  success: COLORS.success,
  warning: COLORS.warning,
  promo: COLORS.orange,
};

const TYPE_LABEL: Record<NotificationType, string> = {
  info: 'Info',
  success: 'Success',
  warning: 'Important',
  promo: 'Promotion',
};

function formatDate(value: FirestoreDate): string {
  if (!value) return '';

  let date: Date;

  if (typeof value === 'object') {
    const seconds = value._seconds ?? value.seconds;
    date = seconds !== undefined ? new Date(seconds * 1000) : new Date(NaN);
  } else {
    date = new Date(value);
  }

  if (isNaN(date.getTime())) return '';

  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function NotificationsScreen() {
  const { notifications, unreadCount, loading, error, reload, markRead, markAllRead } =
    useNotifications();

  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  const renderItem = ({ item }: { item: TechnicianNotification }) => {
    const type: NotificationType = TYPE_COLOR[item.type] ? item.type : 'info';

    return (
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => markRead(item.id)}
        style={[styles.card, !item.read && styles.cardUnread]}
      >
        <View style={styles.iconWrap}>
          <Text style={styles.icon}>🔔</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.topRow}>
            <Text style={styles.title} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={[styles.badge, { color: TYPE_COLOR[type] }]}>{TYPE_LABEL[type]}</Text>
          </View>

          <Text style={styles.message}>{item.message}</Text>
          <Text style={styles.date}>{formatDate(item.createdAt)}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={COLORS.orange} size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        {/* <View>
          <Text style={styles.heading}>Notifications</Text>
          <Text style={styles.subheading}>
            {unreadCount > 0 ? `${unreadCount} unread` : 'You’re all caught up'}
          </Text>
        </View> */}

        {unreadCount > 0 && (
          <TouchableOpacity onPress={markAllRead} style={styles.markAllBtn}>
            <Text style={styles.markAllText}>Mark all as read</Text>
          </TouchableOpacity>
        )}
      </View>

      {error && notifications.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>Couldn’t load notifications</Text>
          <Text style={styles.emptyText}>{error}</Text>
          <TouchableOpacity onPress={reload} style={styles.retryBtn}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={notifications.length === 0 ? styles.emptyContainer : styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={COLORS.orange}
              colors={[COLORS.orange]}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>No notifications yet</Text>
              <Text style={styles.emptyText}>Announcements from FixMate will appear here.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: COLORS.bg,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 12,
  },
  heading: { color: COLORS.text, fontSize: 24, fontWeight: '700' },
  subheading: { color: COLORS.muted, fontSize: 13, marginTop: 4 },

  markAllBtn: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,113,0,0.30)',
    backgroundColor: 'rgba(255,113,0,0.10)',
  },
  markAllText: { color: '#ff9a42', fontSize: 12, fontWeight: '700' },

  list: { paddingHorizontal: 16, paddingBottom: 28, gap: 12 },
  emptyContainer: { flexGrow: 1 },

  card: {
    flexDirection: 'row',
    gap: 14,
    padding: 16,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.panel,
  },
  cardUnread: { borderColor: 'rgba(255,113,0,0.35)', backgroundColor: '#15110d' },

  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,113,0,0.10)',
  },
  icon: { fontSize: 18 },

  body: { flex: 1 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  title: { flex: 1, color: COLORS.text, fontSize: 14, fontWeight: '700' },
  badge: { fontSize: 11, fontWeight: '700' },

  message: { color: COLORS.muted, fontSize: 13, lineHeight: 20, marginTop: 6 },
  date: { color: '#5f626c', fontSize: 11, marginTop: 8 },

  emptyTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: COLORS.muted, fontSize: 13, textAlign: 'center', marginTop: 6 },
  retryBtn: {
    marginTop: 16,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: COLORS.orange,
  },
  retryText: { color: '#0b0b0f', fontWeight: '700', fontSize: 13 },
});