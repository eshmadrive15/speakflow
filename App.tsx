import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from './src/theme/colors';
import { PracticeScreen } from './src/screens/PracticeScreen';
import { ErrorLogScreen } from './src/screens/ErrorLogScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

type Tab = 'practice' | 'errors' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('practice');
  const [errorRefreshToken, setErrorRefreshToken] = useState(0);

  const bumpRefresh = () => setErrorRefreshToken((n) => n + 1);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <StatusBar style="light" />
        <View style={styles.content}>
          {activeTab === 'practice' && (
            <PracticeScreen
              onErrorsUpdated={bumpRefresh}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}
          {activeTab === 'errors' && (
            <ErrorLogScreen refreshToken={errorRefreshToken} />
          )}
          {activeTab === 'settings' && (
            <SettingsScreen onDataCleared={bumpRefresh} />
          )}
        </View>

        <View style={styles.tabBar}>
          <TabButton
            icon={activeTab === 'practice' ? 'mic' : 'mic-outline'}
            label="Practice"
            active={activeTab === 'practice'}
            onPress={() => setActiveTab('practice')}
          />
          <TabButton
            icon={activeTab === 'errors' ? 'analytics' : 'analytics-outline'}
            label="Error Log"
            active={activeTab === 'errors'}
            onPress={() => {
              bumpRefresh();
              setActiveTab('errors');
            }}
          />
          <TabButton
            icon={activeTab === 'settings' ? 'settings' : 'settings-outline'}
            label="Settings"
            active={activeTab === 'settings'}
            onPress={() => setActiveTab('settings')}
          />
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function TabButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.tabItem} onPress={onPress}>
      <Ionicons
        name={icon}
        size={22}
        color={active ? Colors.accent : Colors.textMuted}
      />
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 8,
    paddingBottom: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  tabLabelActive: {
    color: Colors.accent,
  },
});
