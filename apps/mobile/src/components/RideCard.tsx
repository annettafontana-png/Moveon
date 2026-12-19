import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { categoryMeta, palette, useTheme } from '../theme';
import type { Ride } from '../api/listings';
import { formatDeparture, rupees } from '../format';

/** A search result. It only shows what the server returned: no invented ratings or availability. */
export function RideCard({ ride }: { ride: Ride }) {
  const t = useTheme();
  const m = categoryMeta[ride.category];
  const seats = `${ride.availableSeats} seat${ride.availableSeats === 1 ? '' : 's'} left`;
  const who = ride.verified ? '\u2714 Verified' : 'Not verified';
  const rating = ride.rating === null ? 'New' : `\u2605 ${ride.rating.toFixed(1)}`;
  return (
    <View
      accessible
      accessibilityLabel={`${m.label}. ${ride.origin} to ${ride.destination}. ${formatDeparture(ride.departsAt)}. ${seats}. ${rupees(ride.pricePerSeat)} per seat. ${who}.`}
      style={[s.card, { backgroundColor: t.surface, borderColor: m.color }]}
    >
      <View style={s.top}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '700', flex: 1 }}>{ride.origin} {'\u2192'} {ride.destination}</Text>
        <Text style={{ color: m.color, fontWeight: '700' }}>{m.label}</Text>
      </View>
      <Text style={{ color: t.text }}>{formatDeparture(ride.departsAt)}</Text>
      <Text style={{ color: t.sub }}>{seats}{ride.allowsFullVehicle ? ' \u00b7 Full vehicle available' : ''}</Text>
      <Text style={{ color: t.sub }}>Starts {ride.pickupDistanceKm} km from your pickup \u00b7 ends {ride.dropDistanceKm} km from your drop</Text>
      <View style={s.bottom}>
        <Text style={{ color: ride.verified ? palette.successGreen : t.sub }}>{who} \u00b7 {rating}</Text>
        <Text style={{ color: t.text, fontSize: 18, fontWeight: '800' }}>{rupees(ride.pricePerSeat)}<Text style={{ fontSize: 12, fontWeight: '400', color: t.sub }}> / seat</Text></Text>
      </View>
      {ride.isDemo ? <Text style={{ color: palette.warningAmber, fontSize: 12 }}>Demo data, not a real ride</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1.5, borderRadius: 18, padding: 14, gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
});
