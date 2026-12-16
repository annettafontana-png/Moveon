import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text } from 'react-native';
import { HomeScreen } from '../screens/HomeScreen';
import { ExploreScreen } from '../screens/ExploreScreen';
import { PublishScreen } from '../screens/PublishScreen';
import { BookingsScreen } from '../screens/BookingsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { useTheme, palette } from '../theme';

const Tab = createBottomTabNavigator();
const icons: Record<string, string> = { Home: '🏠', Explore: '🧭', Publish: '➕', Bookings: '🎫', Profile: '👤' };

export function RootNavigator() {
  const t = useTheme();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.border, height: 64 },
        tabBarActiveTintColor: t.primary,
        tabBarInactiveTintColor: t.sub,
        tabBarIcon: () => <Text style={{ fontSize: route.name === 'Publish' ? 26 : 20 }}>{icons[route.name]}</Text>,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarAccessibilityLabel: route.name,
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Explore" component={ExploreScreen} />
      <Tab.Screen name="Publish" component={PublishScreen} options={{ tabBarActiveTintColor: palette.deepIndigo }} />
      <Tab.Screen name="Bookings" component={BookingsScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
