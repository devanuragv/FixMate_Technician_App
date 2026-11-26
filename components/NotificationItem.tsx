import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../config';

type Props = {
  title: string;
  message: string;
  time?: string;
  read?: boolean;
  onPress?: () => void;
};

export default function NotificationItem({ title, message, time, read, onPress }: Props) {
  return (
    <Pressable onPress={onPress} style={[styles.row, !read && styles.unread]}>
      {!read ? <View style={styles.dot} /> : <View style={styles.dotSpace} />}
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message} numberOfLines={3}>
          {message}
        </Text>
        {time ? <Text style={styles.time}>{time}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    padding: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  unread: { backgroundColor: '#EEF6F6' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary, marginTop: 6, marginRight: 10 },
  dotSpace: { width: 18 },
  title: { fontSize: 15, fontWeight: '600', color: COLORS.text },
  message: { fontSize: 14, color: COLORS.muted, marginTop: 2 },
  time: { fontSize: 12, color: COLORS.muted, marginTop: 6 },
});