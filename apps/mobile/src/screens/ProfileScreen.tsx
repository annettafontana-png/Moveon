import React from 'react';
import { ScrollView, View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { CashbackBanner } from '../components/CashbackBanner';

const docs = [
  { name: 'Identity', status: 'NOT_SUBMITTED' },
  { name: 'Driving licence', status: 'NOT_SUBMITTED' },
  { name: 'Vehicle registration', status: 'NOT_SUBMITTED' },
  { name: 'Insurance', status: 'NOT_SUBMITTED' },
];

export function ProfileScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, gap: 14, paddingBottom: 40 }}>
      <Text style={{ color: t.text, fontSize: 24, fontWeight: '800' }}>Profile</Text>
      <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>Cashback wallet</Text>
      <CashbackBanner state="ELIGIBLE" />
      <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>Verification</Text>
      <Text style={{ color: t.sub, fontSize: 12 }}>A verified badge appears only after review is approved. Verification is not a substitute for legal approval or permits.</Text>
      {docs.map((d) => (
        <View key={d.name} style={{ backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: 14, padding: 14, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: t.text }}>{d.name}</Text>
          <Text style={{ color: t.sub }}>{d.status.replace('_', ' ')}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
