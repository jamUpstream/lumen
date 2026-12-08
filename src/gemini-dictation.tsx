import { requireOptionalNativeModule } from 'expo';
import { File } from 'expo-file-system';
import { fetch as request } from 'expo/fetch';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { IconButton, Label } from './ui';
import { VoiceWaveform } from './voice-waveform';

const audio = Platform.OS === 'web' || requireOptionalNativeModule('ExpoAudio')
  ? require('expo-audio') as typeof import('expo-audio') : undefined;
export const geminiRecordingAvailable = !!audio;

async function transcribe(data: string, mime: string, apiKey: string, signal: AbortSignal) {
  const response = await request('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST', signal, redirect: 'error', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({ model: 'gemini-3.5-transcribe', store: false, input: [{ type: 'audio', data, mime_type: mime }] }),
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'Lumen reached its transcription limit. Try again later or switch to device dictation.'
    : response.status === 401 || response.status === 403 ? 'Lumen couldn’t use the transcription key. Check your connection in Settings.'
      : 'Lumen couldn’t transcribe the recording. Try again or switch to device dictation.');
  const result: { steps?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }> } = await response.json();
  return result.steps?.filter(({ type }) => type === 'model_output')
    .flatMap(({ content }) => content?.filter(({ type, text }) => type === 'text' && !!text).map(({ text }) => text) ?? [])
    .join(' ').trim() ?? '';
}

async function readRecording(uri: string) {
  if (Platform.OS !== 'web') return { data: await new File(uri).base64(), mime: 'audio/m4a' };
  const blob = await (await fetch(uri)).blob();
  const mime = blob.type.split(';')[0] === 'audio/mp4' ? 'audio/m4a' : blob.type.split(';')[0];
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  return { data, mime };
}

type GeminiDictationProps = {
  apiKey: string; cancel: () => void; finish: (transcript: string, error?: string) => void;
};

export function GeminiDictation(props: GeminiDictationProps) {
  return audio ? <RecordingInput {...props} module={audio} /> : null;
}

function RecordingInput({ apiKey, cancel, finish, module }: GeminiDictationProps & { module: NonNullable<typeof audio> }) {
  const mimeType = Platform.OS === 'web' && typeof MediaRecorder !== 'undefined' && !MediaRecorder.isTypeSupported('audio/webm')
    ? 'audio/mp4' : 'audio/webm';
  const recorder = module.useAudioRecorder({ ...module.RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000,
    web: { mimeType, bitsPerSecond: 64000 } });
  const [phase, setPhase] = useState<'starting' | 'recording' | 'transcribing'>('starting');
  const endRecording = useRef<(() => void) | undefined>(undefined);
  const callbacks = useRef({ cancel, finish });
  callbacks.current = { cancel, finish };

  useEffect(() => {
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;

    async function record() {
      let recordingMode = false;
      let uri: string | null = null;
      try {
        const permission = await module.requestRecordingPermissionsAsync();
        if (controller.signal.aborted) return;
        if (!permission.granted) throw new Error('Allow microphone access to transcribe speech.');
        if (Platform.OS === 'ios') {
          await module.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
          recordingMode = true;
        }
        if (controller.signal.aborted) return;
        await recorder.prepareToRecordAsync();
        if (controller.signal.aborted) return;
        recorder.record();
        setPhase('recording');
        await new Promise<void>((resolve) => {
          endRecording.current = resolve;
          timeout = setTimeout(() => {
            controller.abort();
            resolve();
            callbacks.current.finish('', 'Recording reached 30 seconds. Try a shorter turn.');
          }, 30_000);
        });
        clearTimeout(timeout);
        endRecording.current = undefined;
        if (!controller.signal.aborted) setPhase('transcribing');
        await recorder.stop();
        uri = recorder.uri;
        if (recordingMode) {
          await module.setAudioModeAsync({ allowsRecording: false });
          recordingMode = false;
        }
        if (controller.signal.aborted) return;
        if (!uri) throw new Error('No audio was recorded. Try again.');
        const { data, mime } = await readRecording(uri);
        if (controller.signal.aborted) return;
        if (!data) throw new Error('No audio was recorded. Try again.');
        timeout = setTimeout(() => {
          controller.abort();
          callbacks.current.finish('', 'Transcription timed out. Try again.');
        }, 20_000);
        const text = await transcribe(data, mime, apiKey, controller.signal);
        if (!controller.signal.aborted) callbacks.current.finish(text, text ? undefined : 'Lumen didn’t detect speech. Try again.');
      } catch (error) {
        if (!controller.signal.aborted) callbacks.current.finish('', error instanceof Error && /^(?:Allow |No audio|Lumen )/u.test(error.message)
          ? error.message : 'Could not record or transcribe audio. Check the microphone and try again.');
      } finally {
        clearTimeout(timeout);
        if (uri) try {
          if (Platform.OS === 'web') URL.revokeObjectURL(uri);
          else {
            const file = new File(uri);
            if (file.exists) file.delete();
          }
        } catch { /* Cache files can already have been removed by the system. */ }
        if (recordingMode) void module.setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      }
    }

    void record();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'background') callbacks.current.cancel();
    });
    return () => {
      subscription.remove();
      controller.abort();
      endRecording.current?.();
      clearTimeout(timeout);
    };
  }, [apiKey, module, recorder]);

  return (
    <View style={styles.row}>
      <IconButton icon="close" label="Cancel dictation" size={38} onPress={cancel} />
      <View style={styles.status}>
        <Label muted kind="small" accessibilityLiveRegion="polite">
          {phase === 'recording' ? 'Recording…' : phase === 'transcribing' ? 'Lumen is transcribing…' : 'Starting microphone…'}
        </Label>
        {phase === 'recording' && <VoiceWaveform testID="dictation-waveform" />}
      </View>
      <IconButton icon="check" label="Transcribe recording" size={40} accent disabled={phase !== 'recording'}
        onPress={() => endRecording.current?.()} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { flex: 1, minWidth: 0, gap: 3 },
});
