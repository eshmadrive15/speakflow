import * as SQLite from 'expo-sqlite';
import {
  DetectedErrorPayload,
  ErrorOccurrence,
  ErrorStatus,
  FreeTalkDomain,
  PracticeMode,
  PracticeSession,
  SpokenError,
} from '../types';

let dbInstance: SQLite.SQLiteDatabase | null = null;

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync('speakflow.db');
  await initSchema(dbInstance);
  return dbInstance;
}

async function initSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS spoken_errors (
      id TEXT PRIMARY KEY NOT NULL,
      pattern_key TEXT UNIQUE NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      rule_summary TEXT NOT NULL,
      example_wrong TEXT NOT NULL,
      example_right TEXT NOT NULL,
      occurrence_count INTEGER NOT NULL DEFAULT 1,
      correct_streak INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      last_occurred_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS error_occurrences (
      id TEXT PRIMARY KEY NOT NULL,
      error_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      original_sentence TEXT NOT NULL,
      corrected_sentence TEXT NOT NULL,
      explanation TEXT NOT NULL,
      audio_uri TEXT,
      start_ms INTEGER NOT NULL DEFAULT 0,
      end_ms INTEGER NOT NULL DEFAULT 0,
      re_recorded_uri TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (error_id) REFERENCES spoken_errors(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS practice_sessions (
      id TEXT PRIMARY KEY NOT NULL,
      mode TEXT NOT NULL,
      domain TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      turn_count INTEGER NOT NULL DEFAULT 0,
      error_count INTEGER NOT NULL DEFAULT 0,
      target_error_ids TEXT NOT NULL DEFAULT '[]'
    );
  `);
}

export async function createSession(
  mode: PracticeMode,
  domain: FreeTalkDomain,
  targetErrorIds: string[] = []
): Promise<PracticeSession> {
  const db = await getDb();
  const session: PracticeSession = {
    id: uid('sess'),
    mode,
    domain,
    startedAt: Date.now(),
    endedAt: null,
    turnCount: 0,
    errorCount: 0,
    targetErrorIds,
  };
  await db.runAsync(
    `INSERT INTO practice_sessions (id, mode, domain, started_at, ended_at, turn_count, error_count, target_error_ids)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    session.id,
    session.mode,
    session.domain,
    session.startedAt,
    null,
    0,
    0,
    JSON.stringify(targetErrorIds)
  );
  return session;
}

export async function updateSessionStats(
  sessionId: string,
  turnDelta: number,
  errorDelta: number,
  ended = false
): Promise<void> {
  const db = await getDb();
  if (ended) {
    await db.runAsync(
      `UPDATE practice_sessions
       SET turn_count = turn_count + ?, error_count = error_count + ?, ended_at = ?
       WHERE id = ?`,
      turnDelta,
      errorDelta,
      Date.now(),
      sessionId
    );
  } else {
    await db.runAsync(
      `UPDATE practice_sessions
       SET turn_count = turn_count + ?, error_count = error_count + ?
       WHERE id = ?`,
      turnDelta,
      errorDelta,
      sessionId
    );
  }
}

export async function recordDetectedError(
  sessionId: string,
  payload: DetectedErrorPayload,
  audioUri: string | null,
  durationMs: number
): Promise<{ errorId: string; occurrenceId: string }> {
  const db = await getDb();
  const now = Date.now();
  const normalizedKey = payload.patternKey.trim().toLowerCase().replace(/\s+/g, '_');

  const existing = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM spoken_errors WHERE pattern_key = ?`,
    normalizedKey
  );

  let errorId: string;
  if (existing) {
    errorId = existing.id;
    // Repeating an error resets its correct streak and reactivates it.
    await db.runAsync(
      `UPDATE spoken_errors
       SET occurrence_count = occurrence_count + 1,
           correct_streak = 0,
           status = 'active',
           example_wrong = ?,
           example_right = ?,
           last_occurred_at = ?
       WHERE id = ?`,
      payload.originalSentence,
      payload.correctedSentence,
      now,
      errorId
    );
  } else {
    errorId = uid('err');
    await db.runAsync(
      `INSERT INTO spoken_errors
       (id, pattern_key, category, title, rule_summary, example_wrong, example_right, occurrence_count, correct_streak, status, last_occurred_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 'active', ?, ?)`,
      errorId,
      normalizedKey,
      payload.category,
      payload.title,
      payload.ruleSummary,
      payload.originalSentence,
      payload.correctedSentence,
      now,
      now
    );
  }

  const startFraction = Math.max(0, Math.min(1, payload.startFraction ?? 0));
  const endFraction = Math.max(startFraction, Math.min(1, payload.endFraction ?? 1));
  const startMs = Math.round(durationMs * startFraction);
  const endMs = Math.round(durationMs * endFraction);

  const occurrenceId = uid('occ');
  await db.runAsync(
    `INSERT INTO error_occurrences
     (id, error_id, session_id, original_sentence, corrected_sentence, explanation, audio_uri, start_ms, end_ms, re_recorded_uri, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    occurrenceId,
    errorId,
    sessionId,
    payload.originalSentence,
    payload.correctedSentence,
    payload.explanation,
    audioUri,
    startMs,
    endMs,
    now
  );

  return { errorId, occurrenceId };
}

export async function recordCorrectUse(errorId: string): Promise<SpokenError | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ correct_streak: number }>(
    `SELECT correct_streak FROM spoken_errors WHERE id = ?`,
    errorId
  );
  if (!row) return null;

  const nextStreak = row.correct_streak + 1;
  const nextStatus: ErrorStatus = nextStreak >= 3 ? 'mastered' : 'active';

  await db.runAsync(
    `UPDATE spoken_errors SET correct_streak = ?, status = ? WHERE id = ?`,
    nextStreak,
    nextStatus,
    errorId
  );
  return getErrorById(errorId);
}

export async function toggleErrorStatus(errorId: string, status: ErrorStatus): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE spoken_errors SET status = ?, correct_streak = ? WHERE id = ?`,
    status,
    status === 'mastered' ? 3 : 0,
    errorId
  );
}

export async function saveReRecordedAudio(
  occurrenceId: string,
  reRecordedUri: string
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE error_occurrences SET re_recorded_uri = ? WHERE id = ?`,
    reRecordedUri,
    occurrenceId
  );
}

function mapErrorRow(row: any): SpokenError {
  return {
    id: row.id,
    patternKey: row.pattern_key,
    category: row.category,
    title: row.title,
    ruleSummary: row.rule_summary,
    exampleWrong: row.example_wrong,
    exampleRight: row.example_right,
    occurrenceCount: row.occurrence_count,
    correctStreak: row.correct_streak,
    status: row.status,
    lastOccurredAt: row.last_occurred_at,
    createdAt: row.created_at,
  };
}

function mapOccurrenceRow(row: any): ErrorOccurrence {
  return {
    id: row.id,
    errorId: row.error_id,
    sessionId: row.session_id,
    originalSentence: row.original_sentence,
    correctedSentence: row.corrected_sentence,
    explanation: row.explanation,
    audioUri: row.audio_uri,
    startMs: row.start_ms,
    endMs: row.end_ms,
    reRecordedUri: row.re_recorded_uri,
    createdAt: row.created_at,
  };
}

export async function getErrorById(errorId: string): Promise<SpokenError | null> {
  const db = await getDb();
  const row = await db.getFirstAsync(`SELECT * FROM spoken_errors WHERE id = ?`, errorId);
  if (!row) return null;
  const occRows = await db.getAllAsync(
    `SELECT * FROM error_occurrences WHERE error_id = ? ORDER BY created_at DESC`,
    errorId
  );
  return {
    ...mapErrorRow(row),
    occurrences: occRows.map(mapOccurrenceRow),
  };
}

export async function listSpokenErrors(statusFilter?: ErrorStatus): Promise<SpokenError[]> {
  const db = await getDb();
  const rows = statusFilter
    ? await db.getAllAsync(
        `SELECT * FROM spoken_errors WHERE status = ? ORDER BY occurrence_count DESC, last_occurred_at DESC`,
        statusFilter
      )
    : await db.getAllAsync(
        `SELECT * FROM spoken_errors ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, occurrence_count DESC, last_occurred_at DESC`
      );

  const errors: SpokenError[] = [];
  for (const row of rows as any[]) {
    const occRows = await db.getAllAsync(
      `SELECT * FROM error_occurrences WHERE error_id = ? ORDER BY created_at DESC LIMIT 10`,
      row.id
    );
    errors.push({
      ...mapErrorRow(row),
      occurrences: occRows.map(mapOccurrenceRow),
    });
  }
  return errors;
}

export async function getTopActiveErrors(limit = 3): Promise<SpokenError[]> {
  const db = await getDb();
  const rows = await db.getAllAsync(
    `SELECT * FROM spoken_errors WHERE status = 'active' ORDER BY occurrence_count DESC, last_occurred_at DESC LIMIT ?`,
    limit
  );
  return rows.map(mapErrorRow);
}

export async function clearAllLocalData(): Promise<void> {
  const db = await getDb();
  await db.execAsync(`
    DELETE FROM error_occurrences;
    DELETE FROM spoken_errors;
    DELETE FROM practice_sessions;
  `);
}
