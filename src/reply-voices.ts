import type { Voice } from 'expo-speech';

export const onlineReplyVoices = [
  { name: 'Aoede', description: 'Breezy' },
  { name: 'Charon', description: 'Informative' },
  { name: 'Gacrux', description: 'Mature' },
  { name: 'Kore', description: 'Firm' },
  { name: 'Leda', description: 'Youthful' },
  { name: 'Orus', description: 'Firm' },
  { name: 'Puck', description: 'Upbeat' },
  { name: 'Sulafat', description: 'Warm' },
] as const;

export function onlineReplyVoice(id: string) {
  return onlineReplyVoices.find(({ name }) => id === `gemini:${name}`);
}

const localeAliases: Record<string, string> = { chn: 'zh-CN', usa: 'en-US', zho: 'zh', eng: 'en' };
const deviceNames: Record<string, string> = {
  '中文(明朗男声)': 'Bright male',
  '中文(清冷女声)': 'Cool female',
  '中文(温柔女声)': 'Gentle female',
  '英文(女声)': 'Female',
  '英文(男声)': 'Male',
};

export function deviceVoiceDetails({ name, language }: Voice) {
  const code = language.replace(/_/gu, '-');
  const locale = localeAliases[code.toLowerCase()] ?? code;
  let description = locale;
  try {
    description = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(locale) ?? locale;
  } catch {
    if (locale === 'zh-CN') description = 'Chinese (China)';
    if (locale === 'en-US') description = 'English (United States)';
  }
  return { name: deviceNames[name.normalize('NFKC').replace(/\s/gu, '')] ?? name, description };
}
