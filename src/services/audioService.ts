import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system/legacy';

const AUDIO_DIR = `${FileSystem.documentDirectory ?? ''}speakflow_audio/`;

let currentRecording: Audio.Recording | null = null;
let currentSound: Audio.Sound | null = null;
let clipStopTimer: ReturnType<typeof setTimeout> | null = null;

async function ensureAudioDir(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  const info = await FileSystem.getInfoAsync(AUDIO_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(AUDIO_DIR, { intermediates: true });
  }
}

export async function requestMicrophonePermission(): Promise<boolean> {
  const { status } = await Audio.requestPermissionsAsync();
  return status === 'granted';
}

export async function startRecording(): Promise<void> {
  const granted = await requestMicrophonePermission();
  if (!granted) {
    throw new Error('Microphone permission is required for speaking practice.');
  }

  await stopPlayback();

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });

  const { recording } = await Audio.Recording.createAsync(
    Audio.RecordingOptionsPresets.HIGH_QUALITY
  );
  currentRecording = recording;
}

export async function stopRecording(prefix = 'turn'): Promise<{
  uri: string;
  durationMs: number;
}> {
  if (!currentRecording) {
    throw new Error('No active recording found.');
  }

  const recording = currentRecording;
  currentRecording = null;

  const status = await recording.getStatusAsync();
  await recording.stopAndUnloadAsync();

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
  });

  const tempUri = recording.getURI();
  if (!tempUri) {
    throw new Error('Failed to retrieve recorded audio URI.');
  }

  await ensureAudioDir();
  const destUri = `${AUDIO_DIR}${prefix}_${Date.now()}.m4a`;
  await FileSystem.copyAsync({ from: tempUri, to: destUri });

  return {
    uri: destUri,
    durationMs: status.durationMillis ?? 0,
  };
}

export async function stopPlayback(): Promise<void> {
  if (clipStopTimer) {
    clearTimeout(clipStopTimer);
    clipStopTimer = null;
  }
  if (currentSound) {
    try {
      await currentSound.stopAsync();
      await currentSound.unloadAsync();
    } catch {
      // Ignore already unloaded sound errors
    }
    currentSound = null;
  }
}

/**
 * Plays a full recorded turn or seeks directly to the timestamped error sentence.
 */
export async function playAudioClip(
  uri: string,
  options?: { startMs?: number; endMs?: number; onFinish?: () => void }
): Promise<void> {
  await stopPlayback();

  const { sound } = await Audio.Sound.createAsync(
    { uri },
    {
      shouldPlay: true,
      positionMillis: options?.startMs ?? 0,
    }
  );
  currentSound = sound;

  sound.setOnPlaybackStatusUpdate((status) => {
    if (!status.isLoaded) return;
    if (status.didJustFinish) {
      options?.onFinish?.();
      stopPlayback();
    }
  });

  if (options?.endMs && options.endMs > (options.startMs ?? 0)) {
    const clipDuration = options.endMs - (options.startMs ?? 0);
    clipStopTimer = setTimeout(() => {
      options.onFinish?.();
      stopPlayback();
    }, clipDuration + 250);
  }
}

export async function readAudioAsBase64(uri: string): Promise<string> {
  return FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
}
