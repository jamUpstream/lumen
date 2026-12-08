import { requireOptionalNativeModule } from 'expo';
import { File, Paths } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { Platform } from 'react-native';

type AudioResult = { steps?: Array<{ type: string; content?: Array<{ type: string; data?: string; mime_type?: string }> }> };
const audio = Platform.OS !== 'web' && requireOptionalNativeModule('ExpoAudio')
  ? require('expo-audio') as typeof import('expo-audio') : undefined;
let sequence = 0;

async function generateVoice(text: string, voice: string, key: string, signal: AbortSignal) {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST', signal, redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      model: 'gemini-3.8-flash-tts', store: false,
      input: [{ type: 'user_input', content: [{ type: 'text', text }] }],
      response_format: { type: 'audio', mime_type: 'audio/wav' },
      generation_config: { speech_config: [{ voice }] },
    }),
  });
  if (!response.ok) throw new Error('Voice generation failed.');
  const interaction: AudioResult = await response.json();
  const clip = interaction.steps?.filter(({ type }) => type === 'model_output')
    .flatMap(({ content }) => content ?? []).findLast(({ type }) => type === 'audio');
  if (!clip?.data || clip.mime_type !== 'audio/wav') throw new Error('Voice generation returned no WAV audio.');
  return clip.data;
}

export function playGeminiVoice(text: string, voice: string, rate: number, key: string, onDone: () => void, onError: () => void) {
  const controller = new AbortController();
  let release: (() => void) | undefined;
  let timeout = setTimeout(() => finish(onError), 30_000);

  function stop() {
    controller.abort();
    clearTimeout(timeout);
    release?.();
    release = undefined;
  }

  function finish(callback: () => void) {
    if (controller.signal.aborted) return;
    stop();
    callback();
  }

  async function play() {
    const wav = await generateVoice(text, voice, key, controller.signal);
    if (controller.signal.aborted) return;
    clearTimeout(timeout);
    if (Platform.OS === 'web') {
      const player = new Audio(`data:audio/wav;base64,${wav}`);
      release = () => { player.pause(); player.removeAttribute('src'); };
      player.playbackRate = rate;
      player.onended = () => finish(onDone);
      player.onerror = () => finish(onError);
      await player.play();
      return;
    }
    if (!audio) throw new Error('Audio playback is unavailable.');
    const clip = new File(Paths.cache, `lumen-voice-${Date.now()}-${++sequence}.wav`);
    function clearClip() {
      try {
        if (clip.exists) clip.delete();
      } catch { /* The cache may have been cleared by the system. */ }
    }
    try {
      clip.create();
      await clip.write(wav, { encoding: 'base64' });
      if (controller.signal.aborted) {
        clearClip();
        return;
      }
      const player = audio.createAudioPlayer(clip.uri);
      const subscription = player.addListener('playbackStatusUpdate', (status) => {
        if (status.didJustFinish) finish(onDone);
        else if (status.isLoaded) clearTimeout(timeout);
      });
      release = () => { subscription.remove(); player.remove(); clearClip(); };
      timeout = setTimeout(() => finish(onError), 8000);
      player.setPlaybackRate(rate, 'high');
      player.play();
    } catch {
      clearClip();
      throw new Error('Audio playback failed.');
    }
  }

  void play().catch(() => finish(onError));
  return stop;
}
