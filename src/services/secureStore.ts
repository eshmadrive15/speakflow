import * as SecureStore from 'expo-secure-store';

const GEMINI_API_KEY_STORE = 'speakflow_gemini_api_key';

export async function getGeminiApiKey(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(GEMINI_API_KEY_STORE);
  } catch {
    return null;
  }
}

export async function saveGeminiApiKey(key: string): Promise<void> {
  const trimmed = key.trim();
  if (!trimmed) {
    await SecureStore.deleteItemAsync(GEMINI_API_KEY_STORE);
    return;
  }
  await SecureStore.setItemAsync(GEMINI_API_KEY_STORE, trimmed);
}

export async function clearGeminiApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(GEMINI_API_KEY_STORE);
}
