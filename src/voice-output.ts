import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { Voice } from 'expo-speech';
import { playGeminiVoice } from './gemini-voice-output';
import { onlineReplyVoice } from './reply-voices';

export const speechOutput = Platform.OS === 'web' || requireOptionalNativeModule('ExpoSpeech')
  ? require('expo-speech') as typeof import('expo-speech') : undefined;
let stopOnlinePlayback: (() => void) | undefined;
let playback = 0;
let deviceStopped = Promise.resolve();
type PlaybackError = (message?: string) => void;

export function availableVoices(): Promise<Voice[]> {
  if (Platform.OS === 'web') {
    return Promise.resolve(window.speechSynthesis?.getVoices().map(({ name, lang, voiceURI }) => ({
      name, language: lang, identifier: voiceURI, quality: 'Default' as Voice['quality'],
    })) ?? []);
  }
  return speechOutput?.getAvailableVoicesAsync() ?? Promise.resolve([]);
}

export function speakReply(answer: string, voice: string, rate: number, onDone: () => void, onError: PlaybackError,
  { geminiKey, deviceFallback = false }: { geminiKey?: string; deviceFallback?: boolean } = {}) {
  stopSpeaking();
  const request = playback;
  const text = answer.replace(/```[\s\S]*?(?:```|$)/gu, ' ')
    .replace(/!?\[([^\]]+)\]\([^)]+\)/gu, '$1').replace(/[*_`#]/gu, '').replace(/\s+/gu, ' ').trim()
    || 'The reply includes code you can read in the chat.';
  const online = onlineReplyVoice(voice);
  if (online && geminiKey) {
    stopOnlinePlayback = playGeminiVoice(text, online.name, rate, geminiKey, onDone, () => {
      if (request !== playback) return;
      if (deviceFallback) speakDevice(text, '', rate, request, onDone, onError);
      else onError();
    });
  } else if (online && !deviceFallback) onError();
  else speakDevice(text, online ? '' : voice, rate, request, onDone, onError);
}

function speakDevice(text: string, voice: string, rate: number, request: number, onDone: () => void, onError: PlaybackError) {
  if (!speechOutput || (Platform.OS === 'web' && !window.speechSynthesis)) {
    onError();
    return;
  }
  const chunks = text.match(/.{1,1000}(?:\s|$)|.{1,1000}/gu) ?? [text];
  if (Platform.OS === 'web') {
    const selected = window.speechSynthesis.getVoices().find(({ voiceURI }) => voiceURI === voice);
    if (voice && !selected) { onError('This device voice is unavailable. Choose another reply voice.'); return; }
    chunks.forEach((chunk, index) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.voice = selected ?? null;
      utterance.rate = rate;
      if (index === chunks.length - 1) utterance.onend = () => { if (request === playback) onDone(); };
      utterance.onerror = (event) => {
        if (request === playback && event.error !== 'canceled' && event.error !== 'interrupted') onError();
      };
      window.speechSynthesis.speak(utterance);
    });
    return;
  }
  const speech = speechOutput;
  function speakNext(index: number) {
    if (request !== playback) return;
    if (index === chunks.length) { onDone(); return; }
    try {
      speech.speak(chunks[index], {
        voice: voice || undefined, rate, onDone: () => speakNext(index + 1),
        onError: (error) => {
          if (request !== playback) return;
          onError(error.message === 'selected_voice_unavailable'
            ? 'This device voice couldn’t be used. Check the voice data in text-to-speech settings.' : undefined);
        },
      });
    } catch { onError(); }
  }
  void deviceStopped.then(() => speakNext(0));
}

export function stopSpeaking() {
  playback++;
  stopOnlinePlayback?.();
  stopOnlinePlayback = undefined;
  if (Platform.OS === 'web') window.speechSynthesis?.cancel();
  else deviceStopped = deviceStopped.then(() => speechOutput?.stop()).catch(() => {});
}
