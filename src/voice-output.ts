import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { Voice } from 'expo-speech';
import { playGeminiVoice } from './gemini-voice-output';
import { onlineReplyVoice } from './reply-voices';

export const speechOutput = Platform.OS === 'web' || requireOptionalNativeModule('ExpoSpeech')
  ? require('expo-speech') as typeof import('expo-speech') : undefined;
let stopOnlinePlayback: (() => void) | undefined;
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
  const text = answer.replace(/```[\s\S]*?(?:```|$)/gu, ' ')
    .replace(/!?\[([^\]]+)\]\([^)]+\)/gu, '$1').replace(/[*_`#]/gu, '').replace(/\s+/gu, ' ').trim()
    || 'The reply includes code you can read in the chat.';
  const online = onlineReplyVoice(voice);
  if (online && geminiKey) {
    stopOnlinePlayback = playGeminiVoice(text, online.name, rate, geminiKey, onDone, () => {
      if (deviceFallback) speakDevice(text, '', rate, onDone, onError);
      else onError();
    });
  } else if (online && !deviceFallback) onError();
  else speakDevice(text, online ? '' : voice, rate, onDone, onError);
}

function speakDevice(text: string, voice: string, rate: number, onDone: () => void, onError: PlaybackError) {
  if (!speechOutput || (Platform.OS === 'web' && !window.speechSynthesis)) {
    onError();
    return;
  }
  const chunks = text.match(/.{1,1000}(?:\s|$)|.{1,1000}/gu) ?? [text];
  if (Platform.OS === 'web') {
    const selected = window.speechSynthesis.getVoices().find(({ voiceURI }) => voiceURI === voice);
    chunks.forEach((chunk, index) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.voice = selected ?? null;
      utterance.rate = rate;
      if (index === chunks.length - 1) utterance.onend = onDone;
      utterance.onerror = (event) => {
        if (event.error !== 'canceled' && event.error !== 'interrupted') onError();
      };
      window.speechSynthesis.speak(utterance);
    });
    return;
  }
  try {
    chunks.forEach((chunk, index) => speechOutput.speak(chunk, {
      voice: voice || undefined, rate, onDone: index === chunks.length - 1 ? onDone : undefined,
      onError: (error) => onError(error.message === 'selected_voice_unavailable'
        ? 'Your phone’s speech engine couldn’t use this voice. Check Android’s text-to-speech settings.' : undefined),
    }));
  } catch {
    onError();
  }
}

export function stopSpeaking() {
  stopOnlinePlayback?.();
  stopOnlinePlayback = undefined;
  if (Platform.OS === 'web') window.speechSynthesis?.cancel();
  else void speechOutput?.stop().catch(() => {});
}
