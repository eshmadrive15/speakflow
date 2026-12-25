export type ErrorCategory = 'grammar_tense' | 'word_choice_phrasing';

export type ErrorStatus = 'active' | 'mastered';

export type PracticeMode = 'free_talk' | 'error_drill';

export type FreeTalkDomain = 'workplace' | 'everyday';

export interface ErrorOccurrence {
  id: string;
  errorId: string;
  sessionId: string;
  originalSentence: string;
  correctedSentence: string;
  explanation: string;
  /** URI to the full turn audio clip saved locally */
  audioUri: string | null;
  /** Approximate start offset in milliseconds where the error sentence begins */
  startMs: number;
  /** Approximate end offset in milliseconds where the error sentence ends */
  endMs: number;
  /** Optional URI to the user's re-recorded corrected sentence */
  reRecordedUri: string | null;
  createdAt: number;
}

export interface SpokenError {
  id: string;
  /** Normalized signature used to group repeated errors */
  patternKey: string;
  category: ErrorCategory;
  title: string;
  ruleSummary: string;
  exampleWrong: string;
  exampleRight: string;
  occurrenceCount: number;
  /** Consecutive correct uses in drills or free-talk; 3 => mastered */
  correctStreak: number;
  status: ErrorStatus;
  lastOccurredAt: number;
  createdAt: number;
  occurrences?: ErrorOccurrence[];
}

export interface PracticeSession {
  id: string;
  mode: PracticeMode;
  domain: FreeTalkDomain;
  startedAt: number;
  endedAt: number | null;
  turnCount: number;
  errorCount: number;
  targetErrorIds: string[];
}

export interface ConversationTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  audioUri?: string | null;
  durationMs?: number;
  timestamp: number;
  detectedErrors?: DetectedErrorPayload[];
}

export interface DetectedErrorPayload {
  patternKey: string;
  category: ErrorCategory;
  title: string;
  ruleSummary: string;
  originalSentence: string;
  correctedSentence: string;
  explanation: string;
  /** Relative fraction (0..1) of the turn where the sentence starts/ends */
  startFraction?: number;
  endFraction?: number;
}

export interface ScenarioPrompt {
  id: string;
  domain: FreeTalkDomain;
  title: string;
  prompt: string;
}
