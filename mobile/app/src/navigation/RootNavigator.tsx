import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { DiagnosticsScreen } from '@/screens/DiagnosticsScreen';
import { EventDetailScreen } from '@/screens/EventDetailScreen';
import { ExportScreen } from '@/screens/ExportScreen';
import { FirstRunScreen } from '@/screens/FirstRunScreen';
import { HistoryScreen } from '@/screens/HistoryScreen';
import { LabelsReviewScreen } from '@/screens/LabelsReviewScreen';
import { RecordScreen } from '@/screens/RecordScreen';
import { ResultScreen } from '@/screens/ResultScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { readPrefs } from '@/storage/prefs';
import { colors } from '@/theme';

import type { RootStackParamList, TabParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tabs = createBottomTabNavigator<TabParamList>();

function TabsNavigator() {
  return (
    <Tabs.Navigator
      screenOptions={{
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textDim,
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { color: colors.text },
        headerTintColor: colors.text,
      }}
    >
      <Tabs.Screen name="RecordTab" component={RecordScreen} options={{ title: 'Record' }} />
      <Tabs.Screen name="HistoryTab" component={HistoryScreen} options={{ title: 'History' }} />
      <Tabs.Screen name="SettingsTab" component={SettingsScreen} options={{ title: 'Settings' }} />
    </Tabs.Navigator>
  );
}

export function RootNavigator() {
  const [ready, setReady] = useState(false);
  const [firstRunDone, setFirstRunDone] = useState(false);

  useEffect(() => {
    void (async () => {
      const prefs = await readPrefs();
      setFirstRunDone(prefs.firstRunComplete);
      setReady(true);
    })();
  }, []);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <NavigationContainer
      theme={{
        ...DarkTheme,
        colors: {
          ...DarkTheme.colors,
          background: colors.bg,
          card: colors.surface,
          text: colors.text,
          border: colors.border,
          primary: colors.accent,
        },
      }}
    >
      <Stack.Navigator
        initialRouteName={firstRunDone ? 'Tabs' : 'FirstRun'}
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTitleStyle: { color: colors.text },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="FirstRun" component={FirstRunScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Tabs" component={TabsNavigator} options={{ headerShown: false }} />
        <Stack.Screen name="Result" component={ResultScreen} options={{ title: 'Result' }} />
        <Stack.Screen name="EventDetail" component={EventDetailScreen} options={{ title: 'Recording' }} />
        <Stack.Screen name="LabelsReview" component={LabelsReviewScreen} options={{ title: 'Labels review' }} />
        <Stack.Screen name="Export" component={ExportScreen} options={{ title: 'Export' }} />
        <Stack.Screen name="Diagnostics" component={DiagnosticsScreen} options={{ title: 'Diagnostics' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
