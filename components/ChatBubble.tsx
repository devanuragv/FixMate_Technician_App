import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../config';

type Props = {
  text: string;
  mine: boolean; // true = sent by the technician
  time?: string;
};

export default function ChatBubble({ text, mine, time }: Props) {
  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
        <Text style={[styles.text, mine && { color: '#fff' }]}>{text}</Text>
        {time ? <Text style={[styles.time, mine && { color: '#CFE5E5' }]}>{time}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginVertical: 4, paddingHorizontal: 12 },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '78%', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 16 },
  mine: { backgroundColor: COLORS.primary, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: COLORS.surface, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: COLORS.border },
  text: { fontSize: 15, color: COLORS.text },
  time: { fontSize: 11, color: COLORS.muted, marginTop: 3, alignSelf: 'flex-end' },
});