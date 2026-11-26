import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../config';

type Props = {
  label: string;
  value: string | number;
  color?: string;
};

export default function StatCard({ label, value, color = COLORS.primary }: Props) {
  return (
    <View style={[styles.card, { borderLeftColor: color }]}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderLeftWidth: 4,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  value: { fontSize: 22, fontWeight: '700', color: COLORS.text },
  label: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
});