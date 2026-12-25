import { DetectedErrorPayload, FreeTalkDomain, PracticeMode, SpokenError } from '../types';
import { readAudioAsBase64 } from './audioService';

const GEMINI_REST_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_LIVE_WS_BASE =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent';

export interface GeminiLiveCallbacks {
  onOpen?: () => void;
  onTextChunk?: (text: string) => void;
  onTurnComplete?: () => void;
  onError?: (err: string) => void;
  onClose?: () => void;
}

/**
 * WebSocket client for real-time Gemini Live bidirectional voice chat.
 * Uses the user's on-device API key directly for local-only mode.
 */
export class GeminiLiveClient {
  private ws: WebSocket | null = null;

  connect(apiKey: string, systemInstruction: string, callbacks: GeminiLiveCallbacks): void {
    this.disconnect();
    const url = `${GEMINI_LIVE_WS_BASE}?key=${encodeURIComponent(apiKey)}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          setup: {
            model: 'models/gemini-2.0-flash-exp',
            generationConfig: {
              responseModalities: ['TEXT'],
            },
            systemInstruction: {
              parts: [{ text: systemInstruction }],
            },
          },
        })
      );
      callbacks.onOpen?.();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        const parts = msg?.serverContent?.modelTurn?.parts ?? [];
        for (const part of parts) {
          if (part.text) callbacks.onTextChunk?.(part.text);
        }
        if (msg?.serverContent?.turnComplete) {
          callbacks.onTurnComplete?.();
        }
      } catch {
        // Ignore non-JSON keepalive frames
      }
    };

    ws.onerror = () => {
      callbacks.onError?.('Gemini Live WebSocket connection error.');
    };

    ws.onclose = () => {
      this.ws = null;
      callbacks.onClose?.();
    };
  }

  sendUserText(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text }] }],
          turnComplete: true,
        },
      })
    );
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export interface TurnAnalysisResult {
  transcript: string;
  assistantReply: string;
  detectedErrors: DetectedErrorPayload[];
  practicedTargetErrorIds: string[];
}

export function buildSystemPrompt(
  mode: PracticeMode,
  domain: FreeTalkDomain,
  targetErrors: SpokenError[]
): string {
  const domainText =
    domain === 'workplace'
      ? 'workplace English (meetings, standups, updates, interviews, emails)'
      : 'everyday English (casual conversations, errands, opinions, small talk)';

  if (mode === 'error_drill' && targetErrors.length > 0) {
    const list = targetErrors
      .map((e, i) => `${i + 1}. "${e.title}" (wrong: "${e.exampleWrong}" -> right: "${e.exampleRight}")`)
      .join('\n');
    return `You are a friendly English speaking partner for ${domainText}.
The user is doing a targeted drill to fix these repeated mistakes:
${list}
Keep the conversation natural and engaging (1-3 short sentences per reply). Do NOT lecture or interrupt flow during your reply.`;
  }

  return `You are a friendly English speaking partner for ${domainText}.
Keep the conversation natural and encouraging (1-3 short sentences per reply).
IMPORTANT: Maintain natural flow — do NOT correct the user's grammar inside your conversational reply.`;
}

/**
 * Sends a recorded speaking turn to Gemini 2.5 Flash for:
 * 1) Verbatim transcription
 * 2) Natural conversational reply (without interrupting flow)
 * 3) Silent error logging for Grammar & verb tense and Word choice & phrasing
 */
export async function analyzeTurnAudio(params: {
  apiKey: string;
  audioUri: string;
  mode: PracticeMode;
  domain: FreeTalkDomain;
  targetErrors: SpokenError[];
  historySummary: string;
}): Promise<TurnAnalysisResult> {
  const base64Audio = await readAudioAsBase64(params.audioUri);
  const systemPrompt = buildSystemPrompt(params.mode, params.domain, params.targetErrors);

  const targetIdsHint =
    params.targetErrors.length > 0
      ? params.targetErrors.map((e) => `${e.id}: ${e.title}`).join('; ')
      : 'none';

  const instruction = `${systemPrompt}

Recent conversation context:
${params.historySummary || '(Start of session)'}

Listen to the user's audio recording and respond strictly with valid JSON matching this schema:
{
  "transcript": "exact verbatim transcript of what the user said",
  "assistantReply": "your natural 1-3 sentence conversational reply (do NOT correct errors here)",
  "detectedErrors": [
    {
      "patternKey": "short_normalized_snake_case_rule_name",
      "category": "grammar_tense" | "word_choice_phrasing",
      "title": "Short readable error label",
      "ruleSummary": "Brief rule explanation",
      "originalSentence": "exact sentence where the user made the error",
      "correctedSentence": "natural corrected version of that sentence",
      "explanation": "1 concise sentence explaining why",
      "startFraction": 0.0,
      "endFraction": 1.0
    }
  ],
  "practicedTargetErrorIds": ["ids from target list that the user used CORRECTLY in this turn"]
}

Target errors list for practicedTargetErrorIds: ${targetIdsHint}
Only flag genuine errors in "grammar_tense" or "word_choice_phrasing". If there are no errors, return an empty detectedErrors array.`;

  const res = await fetch(
    `${GEMINI_REST_BASE}/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(params.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: instruction },
              {
                inlineData: {
                  mimeType: 'audio/mp4',
                  data: base64Audio,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as TurnAnalysisResult;
  return {
    transcript: parsed.transcript ?? '',
    assistantReply: parsed.assistantReply ?? 'Got it! Tell me more about that.',
    detectedErrors: Array.isArray(parsed.detectedErrors) ? parsed.detectedErrors : [],
    practicedTargetErrorIds: Array.isArray(parsed.practicedTargetErrorIds)
      ? parsed.practicedTargetErrorIds
      : [],
  };
}

export async function testGeminiConnection(apiKey: string): Promise<boolean> {
  const res = await fetch(
    `${GEMINI_REST_BASE}/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey.trim())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
      }),
    }
  );
  return res.ok;
}
