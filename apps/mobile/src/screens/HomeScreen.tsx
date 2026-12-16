import React from 'react';
import { ScrollView, View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, CategoryKey, categoryMeta } from '../theme';
import { SearchCard } from '../components/SearchCard';
import { CategoryCard } from '../components/CategoryCard';
import { CashbackBanner } from '../components/CashbackBanner';
import { demoRoutes, demoRides, DEMO_LABEL } from '../data/demo';

const cats: CategoryKey[] = ['CAR_POOL', 'TAXI', 'BUS', 'BIKE_POOL', 'OFFICE_COMMUTE'];

export function HomeScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 32, paddingHorizontal: 16, gap: 20 }}>
      <View>
        <Text style={{ color: t.sub, fontSize: 14 }}>📍 Current location</Text>
        <Text style={{ color: t.text, fontSize: 28, fontWeight: '800' }}>Where are we going?</Text>
      </View>

      <SearchCard onSearch={() => { /* TODO: navigate to results */ }} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {cats.map((c) => <CategoryCard key={c} category={c} />)}
      </ScrollView>

      <CashbackBanner state="ELIGIBLE" />

      <Section title="Popular routes" note={DEMO_LABEL}>
        {demoRoutes.map((r) => (
          <View key={r.id} style={[s.item, { backgroundColor: t.surface, borderColor: categoryMeta[r.category].color }]}>
            <Text style={{ color: t.text, fontWeight: '700' }}>{r.from} → {r.to}</Text>
            <Text style={{ color: t.sub }}>{categoryMeta[r.category].label} · from ₹{r.price}</Text>
          </View>
        ))}
      </Section>

      <Section title="Rides near you" note={DEMO_LABEL}>
        {demoRides.map((r) => (
          <View key={r.id} style={[s.item, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={{ color: t.text, fontWeight: '700' }}>{r.from} → {r.to} · {r.time}</Text>
            <Text style={{ color: t.sub }}>{r.publisher} {r.verified ? '✔ Verified' : '· Not verified'} · ★ {r.rating} · ₹{r.price}</Text>
          </View>
        ))}
      </Section>

      <Section title="Safety & trust">
        <Text style={{ color: t.sub }}>Verified profiles, Trip OTP, live trip sharing and SOS are built into every journey.</Text>
      </Section>
    </ScrollView>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>{title}</Text>
        {note ? <Text style={{ color: t.sub, fontSize: 12 }}>{note}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const s = StyleSheet.create({ item: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 2 } });
