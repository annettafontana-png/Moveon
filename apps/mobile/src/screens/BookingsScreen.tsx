import React from 'react';
import { ScrollView, View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { demoBookings, DEMO_LABEL } from '../data/demo';

/** Four independent status dimensions shown separately; payment success never means trip completed. */
export function BookingsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, gap: 12 }}>
      <Text style={{ color: t.text, fontSize: 24, fontWeight: '800' }}>Bookings</Text>
      <Text style={{ color: t.sub, fontSize: 12 }}>{DEMO_LABEL}</Text>
      {demoBookings.map((b) => (
        <View key={b.id} style={{ backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: 16, padding: 16, gap: 6 }}>
          <Text style={{ color: t.text, fontWeight: '700' }}>{b.route}</Text>
          <Text style={{ color: t.sub }}>{b.when}</Text>
          <Text style={{ color: t.text }}>Booking: {b.bookingStatus}</Text>
          <Text style={{ color: t.text }}>Payment: {b.paymentStatus}</Text>
          <Text style={{ color: t.text }}>Trip: {b.tripStatus}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
