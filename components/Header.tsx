import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS } from '../config';

type Props = {
  title: string;
  showBack?: boolean;
  onMenuPress?: () => void; // pass navigation.toggleDrawer for drawer screens
  right?: React.ReactNode;
};

export default function Header({ title, showBack, onMenuPress, right }: Props) {
  const router = useRouter();

  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        {showBack ? (
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Go back">
            <Text style={styles.icon}>{'\u2190'}</Text>
          </Pressable>
        ) : onMenuPress ? (
          <Pressable onPress={onMenuPress} hitSlop={10} accessibilityLabel="Open menu">
            <Text style={styles.icon}>{'\u2630'}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.side, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  side: { width: 44 },
  title: { flex: 1, textAlign: 'center', color: '#fff', fontSize: 18, fontWeight: '700' },
  icon: { color: '#fff', fontSize: 22 },
});