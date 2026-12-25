import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';
import {
  clearGeminiApiKey,
  getGeminiApiKey,
  saveGeminiApiKey,
} from '../services/secureStore';
import { testGeminiConnection } from '../services/geminiLive';
import { clearAllLocalData } from '../db/database';

interface SettingsScreenProps {
  onDataCleared: () => void;
}

export function SettingsScreen({ onDataCleared }: SettingsScreenProps) {
  const [apiKey, setApiKey] = useState('');
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const saved = await getGeminiApiKey();
      if (saved) {
        setApiKey(saved);
        setHasSavedKey(true);
      }
    })();
  }, []);

  async function handleSave() {
    await saveGeminiApiKey(apiKey);
    const saved = Boolean(apiKey.trim());
    setHasSavedKey(saved);
    setStatusMessage(saved ? 'API key saved securely on-device.' : 'API key removed.');
  }

  async function handleTestConnection() {
    if (!apiKey.trim()) {
      Alert.alert('Missing Key', 'Enter your Gemini API key first.');
      return;
    }
    setTesting(true);
    setStatusMessage(null);
    try {
      const ok = await testGeminiConnection(apiKey);
      setStatusMessage(
        ok
          ? 'Connected to Google Gemini successfully.'
          : 'Connection failed. Please verify your API key.'
      );
    } catch {
      setStatusMessage('Network error while contacting Gemini.');
    } finally {
      setTesting(false);
    }
  }

  async function handleClearKey() {
    await clearGeminiApiKey();
    setApiKey('');
    setHasSavedKey(false);
    setStatusMessage('API key cleared.');
  }

  function handleClearData() {
    Alert.alert(
      'Clear Local Error Log?',
      'This deletes all tracked errors, occurrences, and session history on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            await clearAllLocalData();
            onDataCleared();
            setStatusMessage('Local error history cleared.');
          },
        },
      ]
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>Local-only storage • Secure on-device key</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Google Gemini API Key</Text>
          {hasSavedKey && (
            <View style={styles.savedBadge}>
              <Ionicons name="shield-checkmark" size={12} color={Colors.success} />
              <Text style={styles.savedBadgeText}>Saved</Text>
            </View>
          )}
        </View>
        <Text style={styles.cardDesc}>
          Your key is stored in encrypted device storage via Expo SecureStore and never
          leaves this phone except when calling Gemini.
        </Text>

        <TextInput
          style={styles.input}
          value={apiKey}
          onChangeText={setApiKey}
          placeholder="AIza..."
          placeholderTextColor={Colors.textMuted}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />

        <View style={styles.btnRow}>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleSave}>
            <Text style={styles.primaryBtnText}>Save Key</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={handleTestConnection}
            disabled={testing}
          >
            {testing ? (
              <ActivityIndicator size="small" color={Colors.accent} />
            ) : (
              <Text style={styles.secondaryBtnText}>Test Connection</Text>
            )}
          </TouchableOpacity>
        </View>

        {hasSavedKey && (
          <TouchableOpacity style={styles.textBtn} onPress={handleClearKey}>
            <Text style={styles.textBtnLabel}>Remove saved key</Text>
          </TouchableOpacity>
        )}

        {statusMessage && <Text style={styles.statusText}>{statusMessage}</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Local Data</Text>
        <Text style={styles.cardDesc}>
          All repeated error logs, streaks, and voice clips are stored locally in SQLite
          and your app document folder.
        </Text>
        <TouchableOpacity style={styles.dangerBtn} onPress={handleClearData}>
          <Ionicons name="trash-outline" size={16} color={Colors.danger} />
          <Text style={styles.dangerBtnText}>Clear Error Log & Sessions</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingHorizontal: 16,
  },
  header: {
    paddingTop: 12,
    paddingBottom: 12,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 26,
    fontWeight: '700',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 14,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  savedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.successSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  savedBadgeText: {
    color: Colors.success,
    fontSize: 11,
    fontWeight: '700',
  },
  cardDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  input: {
    marginTop: 12,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: 14,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: Colors.accent,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accent,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: Colors.accent,
    fontSize: 14,
    fontWeight: '600',
  },
  textBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  textBtnLabel: {
    color: Colors.textMuted,
    fontSize: 12,
  },
  statusText: {
    marginTop: 10,
    color: Colors.accent,
    fontSize: 12,
    fontWeight: '500',
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  dangerBtnText: {
    color: Colors.danger,
    fontSize: 14,
    fontWeight: '600',
  },
});
