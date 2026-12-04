import React from 'react';
import { View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { FONT, colors, shadow } from '@/lib/theme';

/**
 * Bottom tabs on a dark bar, like the Workiz site. The middle yellow "+" is not a real screen:
 * pressing it is intercepted and opens the Add Payment modal, so a payment starts with one tap from either tab.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.mutedOnDark,
        tabBarLabelStyle: { fontWeight: '700', fontSize: 11, fontFamily: FONT },
        tabBarStyle: { height: 66, paddingTop: 6, borderTopWidth: 0, backgroundColor: colors.ink },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color as string} /> }}
      />
      <Tabs.Screen
        name="add"
        options={{
          title: '',
          tabBarAccessibilityLabel: 'Add payment',
          tabBarIcon: () => (
            <View
              style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                backgroundColor: colors.accent,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: -24,
                borderWidth: 4,
                borderColor: colors.ink,
                ...shadow,
                shadowColor: colors.accent,
                shadowOpacity: 0.45,
              }}
            >
              <Ionicons name="add" size={32} color={colors.ink} />
            </View>
          ),
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
            router.push('/payment/new');
          },
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{ title: 'Reports', tabBarIcon: ({ color, size }) => <Ionicons name="bar-chart" size={size} color={color as string} /> }}
      />
    </Tabs>
  );
}
