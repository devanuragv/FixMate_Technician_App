import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../config';

type Props = {
  label: string; // "Today", "This week", "This month"
  amount: number;
  jobs?: number;
  currency?: string;
  highlight?: boolean;
};

export default function EarningsCard({ label, amount, jobs, currency = '\u20B9', highlight }: Props) {
  return (
    <View style={[styles.card, highlight && styles.highlight]}>
      <Text style={[styles.label, highlight && { color: '#CFE5E5' }]}>{label}</Text>
      <Text style={[styles.amount, highlight && { color: '#fff' }]}>
        {currency}
        {Number(amount || 0).toLocaleString('en-IN')}
      </Text>
      {jobs !== undefined ? (
        <Text style={[styles.jobs, highlight && { color: '#CFE5E5' }]}>
          {jobs} {jobs === 1 ? 'job' : 'jobs'}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  highlight: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  label: { fontSize: 13, color: COLORS.muted, marginBottom: 6 },
  amount: { fontSize: 24, fontWeight: '700', color: COLORS.text },
  jobs: { fontSize: 13, color: COLORS.muted, marginTop: 4 },
});