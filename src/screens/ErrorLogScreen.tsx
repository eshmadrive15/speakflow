import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';
import { ErrorOccurrence, ErrorStatus, SpokenError } from '../types';
import {
  listSpokenErrors,
  saveReRecordedAudio,
  toggleErrorStatus,
} from '../db/database';
import {
  playAudioClip,
  startRecording,
  stopPlayback,
  stopRecording,
} from '../services/audioService';

interface ErrorLogScreenProps {
  refreshToken: number;
}

export function ErrorLogScreen({ refreshToken }: ErrorLogScreenProps) {
  const [filter, setFilter] = useState<'all' | ErrorStatus>('all');
  const [errors, setErrors] = useState<SpokenError[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [recordingOccId, setRecordingOccId] = useState<string | null>(null);

  async function loadErrors() {
    const statusFilter = filter === 'all' ? undefined : filter;
    const rows = await listSpokenErrors(statusFilter);
    setErrors(rows);
  }

  useEffect(() => {
    loadErrors();
  }, [filter, refreshToken]);

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, []);

  async function handlePlayOriginal(occ: ErrorOccurrence) {
    if (!occ.audioUri) {
      Alert.alert('No Audio', 'No voice clip was saved for this occurrence.');
      return;
    }
    const key = `orig_${occ.id}`;
    if (playingId === key) {
      await stopPlayback();
      setPlayingId(null);
      return;
    }
    setPlayingId(key);
    await playAudioClip(occ.audioUri, {
      startMs: occ.startMs,
      endMs: occ.endMs > occ.startMs ? occ.endMs : undefined,
      onFinish: () => setPlayingId(null),
    });
  }

  async function handlePlayReRecorded(occ: ErrorOccurrence) {
    if (!occ.reRecordedUri) return;
    const key = `re_${occ.id}`;
    if (playingId === key) {
      await stopPlayback();
      setPlayingId(null);
      return;
    }
    setPlayingId(key);
    await playAudioClip(occ.reRecordedUri, {
      onFinish: () => setPlayingId(null),
    });
  }

  async function handleReRecord(occ: ErrorOccurrence) {
    if (recordingOccId === occ.id) {
      try {
        const { uri } = await stopRecording('rerecord');
        await saveReRecordedAudio(occ.id, uri);
        setRecordingOccId(null);
        await loadErrors();
      } catch (err: any) {
        setRecordingOccId(null);
        Alert.alert('Recording Error', err?.message ?? 'Could not save recording.');
      }
      return;
    }

    try {
      await startRecording();
      setRecordingOccId(occ.id);
    } catch (err: any) {
      Alert.alert('Microphone Error', err?.message ?? 'Could not start recording.');
    }
  }

  async function handleToggleMastered(error: SpokenError) {
    const nextStatus: ErrorStatus =
      error.status === 'mastered' ? 'active' : 'mastered';
    await toggleErrorStatus(error.id, nextStatus);
    await loadErrors();
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Error Log</Text>
        <Text style={styles.subtitle}>
          Auto-mastered after 3 correct uses in a row
        </Text>
      </View>

      <View style={styles.filterRow}>
        {(['all', 'active', 'mastered'] as const).map((item) => (
          <TouchableOpacity
            key={item}
            style={[styles.filterBtn, filter === item && styles.filterBtnActive]}
            onPress={() => setFilter(item)}
          >
            <Text
              style={[
                styles.filterText,
                filter === item && styles.filterTextActive,
              ]}
            >
              {item[0].toUpperCase() + item.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {errors.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="checkmark-circle-outline" size={34} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>No errors logged yet</Text>
            <Text style={styles.emptyText}>
              Complete a speaking turn in Practice and any grammar or phrasing errors
              will appear here with timestamped voice clips.
            </Text>
          </View>
        ) : (
          errors.map((err) => {
            const latest = err.occurrences?.[0];
            const isGrammar = err.category === 'grammar_tense';
            return (
              <View key={err.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View
                    style={[
                      styles.categoryBadge,
                      {
                        backgroundColor: isGrammar
                          ? Colors.grammarSoft
                          : Colors.wordChoiceSoft,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryText,
                        { color: isGrammar ? Colors.grammar : Colors.wordChoice },
                      ]}
                    >
                      {isGrammar ? 'Grammar & Tense' : 'Word Choice & Phrasing'}
                    </Text>
                  </View>
                  <Text style={styles.countText}>
                    Repeated {err.occurrenceCount}×
                  </Text>
                </View>

                <Text style={styles.errorTitle}>{err.title}</Text>
                <Text style={styles.ruleSummary}>{err.ruleSummary}</Text>

                {/* Streak indicator */}
                <View style={styles.streakRow}>
                  <View style={styles.dots}>
                    {[0, 1, 2].map((idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.dot,
                          idx < err.correctStreak && styles.dotFilled,
                        ]}
                      />
                    ))}
                    <Text style={styles.streakLabel}>
                      {err.status === 'mastered'
                        ? 'Mastered'
                        : `${err.correctStreak}/3 streak`}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={styles.masterBtn}
                    onPress={() => handleToggleMastered(err)}
                  >
                    <Text style={styles.masterBtnText}>
                      {err.status === 'mastered' ? 'Reopen' : 'Mark Mastered'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {latest && (
                  <View style={styles.clipBox}>
                    <Text style={styles.wrongText}>“{latest.originalSentence}”</Text>
                    <Text style={styles.rightText}>→ “{latest.correctedSentence}”</Text>

                    <View style={styles.clipActions}>
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => handlePlayOriginal(latest)}
                      >
                        <Ionicons
                          name={playingId === `orig_${latest.id}` ? 'stop' : 'play'}
                          size={14}
                          color={Colors.accent}
                        />
                        <Text style={styles.actionBtnText}>
                          {playingId === `orig_${latest.id}` ? 'Stop' : 'Play Error Clip'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.actionBtn,
                          recordingOccId === latest.id && styles.recordingBtn,
                        ]}
                        onPress={() => handleReRecord(latest)}
                      >
                        <Ionicons
                          name={recordingOccId === latest.id ? 'stop' : 'mic'}
                          size={14}
                          color={recordingOccId === latest.id ? '#fff' : Colors.success}
                        />
                        <Text
                          style={[
                            styles.actionBtnText,
                            {
                              color:
                                recordingOccId === latest.id
                                  ? '#fff'
                                  : Colors.success,
                            },
                          ]}
                        >
                          {recordingOccId === latest.id ? 'Stop & Save' : 'Re-record Fix'}
                        </Text>
                      </TouchableOpacity>

                      {latest.reRecordedUri && (
                        <TouchableOpacity
                          style={styles.actionBtn}
                          onPress={() => handlePlayReRecorded(latest)}
                        >
                          <Ionicons
                            name={
                              playingId === `re_${latest.id}` ? 'stop' : 'volume-high'
                            }
                            size={14}
                            color={Colors.textPrimary}
                          />
                          <Text style={[styles.actionBtnText, { color: Colors.textPrimary }]}>
                            My Fix
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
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
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  filterBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterBtnActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  filterText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  filterTextActive: {
    color: '#fff',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 24,
    gap: 12,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 28,
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 20,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 10,
  },
  emptyText: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  categoryBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '700',
  },
  countText: {
    color: Colors.warning,
    fontSize: 12,
    fontWeight: '700',
  },
  errorTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  ruleSummary: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 3,
    lineHeight: 18,
  },
  streakRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.border,
  },
  dotFilled: {
    backgroundColor: Colors.success,
  },
  streakLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginLeft: 4,
  },
  masterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceElevated,
  },
  masterBtnText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  clipBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  wrongText: {
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 18,
  },
  rightText: {
    color: '#86EFAC',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
    fontWeight: '500',
  },
  clipActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  recordingBtn: {
    backgroundColor: Colors.danger,
    borderColor: Colors.danger,
  },
  actionBtnText: {
    color: Colors.accent,
    fontSize: 12,
    fontWeight: '600',
  },
});
