import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { useTheme, palette } from '../theme';

export function SearchCard({ onSearch }: { onSearch: (q: { from: string; to: string; passengers: number }) => void }) {
  const t = useTheme();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [passengers, setPassengers] = useState(1);
  return (
    <View style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <TextInput value={from} onChangeText={setFrom} placeholder="From" placeholderTextColor={t.sub} style={[s.input, { color: t.text, borderColor: t.border }]} accessibilityLabel="From location" />
      <TextInput value={to} onChangeText={setTo} placeholder="To" placeholderTextColor={t.sub} style={[s.input, { color: t.text, borderColor: t.border }]} accessibilityLabel="Destination" />
      <View style={s.row}>
        <Text style={{ color: t.sub }}>Today</Text>
        <View style={s.stepper}>
          <Pressable onPress={() => setPassengers(Math.max(1, passengers - 1))} accessibilityLabel="Fewer passengers" style={s.step}><Text style={{ color: t.text, fontSize: 20 }}>−</Text></Pressable>
          <Text style={{ color: t.text, fontWeight: '600' }}>{passengers} passenger{passengers > 1 ? 's' : ''}</Text>
          <Pressable onPress={() => setPassengers(Math.min(6, passengers + 1))} accessibilityLabel="More passengers" style={s.step}><Text style={{ color: t.text, fontSize: 20 }}>+</Text></Pressable>
        </View>
      </View>
      <Pressable onPress={() => onSearch({ from, to, passengers })} accessibilityRole="button" style={({ pressed }) => [s.btn, { opacity: pressed ? 0.9 : 1 }]}>
        <Text style={s.btnText}>Search  →</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, padding: 16, gap: 10, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, height: 48, fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  step: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  btn: { backgroundColor: palette.deepIndigo, borderRadius: 16, height: 52, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
