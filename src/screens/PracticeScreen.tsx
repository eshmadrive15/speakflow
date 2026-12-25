import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';
import {
  ConversationTurn,
  FreeTalkDomain,
  PracticeMode,
  SpokenError,
} from '../types';
import { SCENARIO_PROMPTS } from '../data/scenarios';
import {
  createSession,
  getTopActiveErrors,
  recordCorrectUse,
  recordDetectedError,
  updateSessionStats,
} from '../db/database';
import { getGeminiApiKey } from '../services/secureStore';
import {
  playAudioClip,
  startRecording,
  stopPlayback,
  stopRecording,
} from '../services/audioService';
import { analyzeTurnAudio } from '../services/geminiLive';

interface PracticeScreenProps {
  onErrorsUpdated: () => void;
  onOpenSettings: () => void;
}

export function PracticeScreen({
  onErrorsUpdated,
  onOpenSettings,
}: PracticeScreenProps) {
  const [mode, setMode] = useState<PracticeMode>('free_talk');
  const [domain, setDomain] = useState<FreeTalkDomain>('workplace');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [targetErrors, setTargetErrors] = useState<SpokenError[]>([]);
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [activePrompt, setActivePrompt] = useState(SCENARIO_PROMPTS[0]);
  const [playingTurnId, setPlayingTurnId] = useState<string | null>(null);

  useEffect(() => {
    const filtered = SCENARIO_PROMPTS.filter((s) => s.domain === domain);
    if (filtered.length > 0) setActivePrompt(filtered[0]);
  }, [domain]);

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, []);

  async function ensureSession(): Promise<string> {
    if (sessionId && !sessionEnded) return sessionId;
    const targets = mode === 'error_drill' ? await getTopActiveErrors(3) : [];
    setTargetErrors(targets);
    const session = await createSession(
      mode,
      domain,
      targets.map((t) => t.id)
    );
    setSessionId(session.id);
    setSessionEnded(false);
    setTurns([]);
    return session.id;
  }

  async function handleToggleRecording() {
    if (isAnalyzing) return;

    if (!isRecording) {
      const apiKey = await getGeminiApiKey();
      if (!apiKey) {
        Alert.alert(
          'Gemini API Key Needed',
          'Add your Gemini API key in Settings to start live English practice.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Go to Settings', onPress: onOpenSettings },
          ]
        );
        return;
      }

      try {
        await ensureSession();
        await startRecording();
        setIsRecording(true);
      } catch (err: any) {
        Alert.alert('Recording Error', err?.message ?? 'Could not start recording.');
      }
      return;
    }

    // Stop recording and send to Gemini silently
    setIsRecording(false);
    setIsAnalyzing(true);
    try {
      const { uri, durationMs } = await stopRecording('turn');
      const apiKey = await getGeminiApiKey();
      if (!apiKey) throw new Error('Missing Gemini API key.');

      const currentSessionId = await ensureSession();
      const historySummary = turns
        .slice(-6)
        .map((t) => `${t.role === 'user' ? 'User' : 'Partner'}: ${t.text}`)
        .join('\n');

      const result = await analyzeTurnAudio({
        apiKey,
        audioUri: uri,
        mode,
        domain,
        targetErrors,
        historySummary,
      });

      const userTurn: ConversationTurn = {
        id: `u_${Date.now()}`,
        role: 'user',
        text: result.transcript,
        audioUri: uri,
        durationMs,
        timestamp: Date.now(),
        detectedErrors: result.detectedErrors,
      };

      const assistantTurn: ConversationTurn = {
        id: `a_${Date.now() + 1}`,
        role: 'assistant',
        text: result.assistantReply,
        timestamp: Date.now() + 1,
      };

      setTurns((prev) => [...prev, userTurn, assistantTurn]);

      for (const errPayload of result.detectedErrors) {
        await recordDetectedError(currentSessionId, errPayload, uri, durationMs);
      }

      for (const practicedId of result.practicedTargetErrorIds) {
        await recordCorrectUse(practicedId);
      }

      await updateSessionStats(
        currentSessionId,
        1,
        result.detectedErrors.length,
        false
      );
      onErrorsUpdated();
    } catch (err: any) {
      Alert.alert(
        'Analysis Error',
        err?.message ?? 'Failed to analyze your speaking turn.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleEndSession() {
    if (sessionId && !sessionEnded) {
      await updateSessionStats(sessionId, 0, 0, true);
      setSessionEnded(true);
      onErrorsUpdated();
    }
  }

  async function handlePlayTurn(turn: ConversationTurn) {
    if (!turn.audioUri) return;
    if (playingTurnId === turn.id) {
      await stopPlayback();
      setPlayingTurnId(null);
      return;
    }
    setPlayingTurnId(turn.id);
    await playAudioClip(turn.audioUri, {
      onFinish: () => setPlayingTurnId(null),
    });
  }

  const totalErrorsThisSession = turns.reduce(
    (sum, t) => sum + (t.detectedErrors?.length ?? 0),
    0
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>SpeakFlow</Text>
        <Text style={styles.subtitle}>Natural flow • Silent error tracking</Text>
      </View>

      {/* Mode Switcher */}
      <View style={styles.segmentRow}>
        <TouchableOpacity
          style={[styles.segment, mode === 'free_talk' && styles.segmentActive]}
          onPress={() => {
            setMode('free_talk');
            setSessionId(null);
            setTurns([]);
            setSessionEnded(false);
          }}
        >
          <Ionicons
            name="chatbubbles-outline"
            size={16}
            color={mode === 'free_talk' ? '#fff' : Colors.textSecondary}
          />
          <Text
            style={[
              styles.segmentText,
              mode === 'free_talk' && styles.segmentTextActive,
            ]}
          >
            Free-Talk
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segment, mode === 'error_drill' && styles.segmentActive]}
          onPress={() => {
            setMode('error_drill');
            setSessionId(null);
            setTurns([]);
            setSessionEnded(false);
          }}
        >
          <Ionicons
            name="flash-outline"
            size={16}
            color={mode === 'error_drill' ? '#fff' : Colors.textSecondary}
          />
          <Text
            style={[
              styles.segmentText,
              mode === 'error_drill' && styles.segmentTextActive,
            ]}
          >
            Error Drill
          </Text>
        </TouchableOpacity>
      </View>

      {/* Domain chips for Free-Talk */}
      {mode === 'free_talk' && (
        <View style={styles.chipRow}>
          {(['workplace', 'everyday'] as FreeTalkDomain[]).map((item) => (
            <TouchableOpacity
              key={item}
              style={[styles.chip, domain === item && styles.chipActive]}
              onPress={() => setDomain(item)}
            >
              <Text
                style={[styles.chipText, domain === item && styles.chipTextActive]}
              >
                {item === 'workplace' ? 'Workplace' : 'Everyday'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <ScrollView
        style={styles.feed}
        contentContainerStyle={styles.feedContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Starter card */}
        <View style={styles.promptCard}>
          <Text style={styles.promptLabel}>
            {mode === 'error_drill' ? 'TARGETED DRILL' : activePrompt.title.toUpperCase()}
          </Text>
          <Text style={styles.promptText}>
            {mode === 'error_drill'
              ? targetErrors.length > 0
                ? `Practice speaking naturally while watching for: ${targetErrors
                    .map((e) => e.title)
                    .join(', ')}.`
                : 'Tap the mic to start. If you have active errors in Error Log, they will be targeted automatically.'
              : activePrompt.prompt}
          </Text>
        </View>

        {/* Conversation Turns */}
        {turns.map((turn) => (
          <View
            key={turn.id}
            style={[
              styles.bubble,
              turn.role === 'user' ? styles.userBubble : styles.assistantBubble,
            ]}
          >
            <View style={styles.bubbleHeader}>
              <Text style={styles.bubbleRole}>
                {turn.role === 'user' ? 'You' : 'Gemini Partner'}
              </Text>
              {turn.audioUri && (
                <TouchableOpacity
                  style={styles.playMiniBtn}
                  onPress={() => handlePlayTurn(turn)}
                >
                  <Ionicons
                    name={playingTurnId === turn.id ? 'stop' : 'play'}
                    size={12}
                    color={Colors.accent}
                  />
                  <Text style={styles.playMiniText}>
                    {playingTurnId === turn.id ? 'Stop' : 'Play'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            <Text style={styles.bubbleText}>{turn.text}</Text>
            {turn.detectedErrors && turn.detectedErrors.length > 0 && (
              <View style={styles.loggedBadge}>
                <Ionicons name="bookmark" size={12} color={Colors.warning} />
                <Text style={styles.loggedBadgeText}>
                  {turn.detectedErrors.length} error
                  {turn.detectedErrors.length > 1 ? 's' : ''} logged silently
                </Text>
              </View>
            )}
          </View>
        ))}

        {/* End of session summary */}
        {sessionEnded && (
          <View style={styles.summaryCard}>
            <Text style={styles.summaryTitle}>Session Review</Text>
            <Text style={styles.summaryText}>
              You completed {turns.filter((t) => t.role === 'user').length} speaking
              turns. {totalErrorsThisSession} error
              {totalErrorsThisSession === 1 ? '' : 's'} logged to your Error Log with
              timestamped voice clips.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Bottom Controls */}
      <View style={styles.controls}>
        {turns.length > 0 && !sessionEnded && (
          <TouchableOpacity style={styles.endBtn} onPress={handleEndSession}>
            <Text style={styles.endBtnText}>End & Review</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[
            styles.micButton,
            isRecording && styles.micButtonRecording,
            isAnalyzing && styles.micButtonDisabled,
          ]}
          onPress={handleToggleRecording}
          disabled={isAnalyzing}
        >
          {isAnalyzing ? (
            <ActivityIndicator color="#fff" size="large" />
          ) : (
            <Ionicons
              name={isRecording ? 'stop' : 'mic'}
              size={30}
              color="#fff"
            />
          )}
        </TouchableOpacity>

        <Text style={styles.micHint}>
          {isAnalyzing
            ? 'Transcribing & logging errors silently...'
            : isRecording
            ? 'Listening... Tap to finish turn'
            : 'Tap to speak'}
        </Text>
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
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 9,
  },
  segmentActive: {
    backgroundColor: Colors.accent,
  },
  segmentText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: '#fff',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: {
    backgroundColor: Colors.accentSoft,
    borderColor: Colors.accent,
  },
  chipText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  chipTextActive: {
    color: Colors.accent,
  },
  feed: {
    flex: 1,
    marginTop: 12,
  },
  feedContent: {
    paddingBottom: 16,
    gap: 10,
  },
  promptCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  promptLabel: {
    color: Colors.accent,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  promptText: {
    color: Colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
  },
  bubble: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
  },
  userBubble: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    marginLeft: 24,
  },
  assistantBubble: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    marginRight: 24,
  },
  bubbleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  bubbleRole: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  playMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: Colors.accentSoft,
  },
  playMiniText: {
    color: Colors.accent,
    fontSize: 11,
    fontWeight: '600',
  },
  bubbleText: {
    color: Colors.textPrimary,
    fontSize: 15,
    lineHeight: 21,
  },
  loggedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: Colors.warningSoft,
  },
  loggedBadgeText: {
    color: Colors.warning,
    fontSize: 11,
    fontWeight: '600',
  },
  summaryCard: {
    backgroundColor: Colors.successSoft,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.success,
  },
  summaryTitle: {
    color: Colors.success,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  summaryText: {
    color: Colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  controls: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  endBtn: {
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  endBtnText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  micButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.accent,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  micButtonRecording: {
    backgroundColor: Colors.danger,
  },
  micButtonDisabled: {
    opacity: 0.7,
  },
  micHint: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 8,
  },
});
