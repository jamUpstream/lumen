import type { Voice } from 'expo-speech';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { ModelPreferenceOptions } from './model-preference-options';
import { Overlay, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import { deviceVoiceDetails, onlineReplyVoice, onlineReplyVoices } from './reply-voices';
import { useLumen } from './state';
import { useToast } from './toast-state';
import { Action, Icon, IconButton, Label, Notice, Pill, Row, SheetHeader, ToggleRow } from './ui';
import { availableVoices, speakReply, stopSpeaking } from './voice-output';

const rates = { Slow: 0.85, Normal: 1, Fast: 1.15 } as const;
const speeds = Object.keys(rates) as (keyof typeof rates)[];
const voiceSources = ['Device', 'Online'] as const;

export function VoiceSettings() {
  const { colors, onlineKeys, preferences, networkOffline, update } = useLumen();
  const showToast = useToast();
  const bottom = useSheetBottomInset();
  const [voices, setVoices] = useState<Voice[]>([]);
  const [picker, setPicker] = useState<'voice' | 'speed' | null>(null);
  const [source, setSource] = useState<(typeof voiceSources)[number]>('Device');
  const [playing, setPlaying] = useState<string | null>(null);
  const selected = voices.find(({ identifier }) => identifier === preferences.voiceId);
  const online = onlineReplyVoice(preferences.voiceId);
  const selectedId = preferences.voiceId;
  const selectedName = online?.name ?? (selected ? deviceVoiceDetails(selected).name : selectedId ? 'Selected device voice' : 'System default');
  const geminiKey = preferences.mode !== 'Offline only' && !networkOffline ? onlineKeys.gemini ?? undefined : undefined;
  const speed = speeds.find((choice) => rates[choice] === preferences.voiceRate) ?? 'Normal';

  useEffect(() => {
    let mounted = true;
    function refresh() {
      void availableVoices().then((items) => {
        if (mounted) setVoices(items.sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name)));
      }).catch(() => {});
    }
    refresh();
    const synthesis = Platform.OS === 'web' ? window.speechSynthesis : undefined;
    synthesis?.addEventListener('voiceschanged', refresh);
    return () => {
      mounted = false;
      synthesis?.removeEventListener('voiceschanged', refresh);
      stopSpeaking();
    };
  }, []);

  function stopPreview() {
    stopSpeaking();
    setPlaying(null);
  }

  function preview(id: string) {
    if (playing === id) { stopPreview(); return; }
    setPlaying(id);
    const language = voices.find(({ identifier }) => identifier === id)?.language ?? '';
    const sample = /^(zh|chn)/iu.test(language) ? '你好，我是 Lumen。你现在听到的是我的语音示例。'
      : 'Hi, I’m Lumen. This is how I’ll sound in voice mode.';
    speakReply(sample, id, preferences.voiceRate, () => setPlaying(null), (message) => {
      setPlaying(null);
      showToast(message ?? (onlineReplyVoice(id) ? 'Could not play this online voice. Check your Gemini connection and try again.'
        : 'Voice playback is unavailable. Check your device’s text-to-speech settings.'), 'error');
    }, { geminiKey });
  }

  const title = picker === 'speed' ? 'Speaking speed' : 'Reply voice';
  const voiceChoices = source === 'Device'
    ? [{ id: '', name: 'System default', description: 'Uses your device’s default voice' },
      ...voices.map((voice) => ({ id: voice.identifier, ...deviceVoiceDetails(voice) }))]
    : onlineReplyVoices.map((voice) => ({ id: `gemini:${voice.name}`, ...voice }));
  const unavailable = source === 'Online' && !geminiKey;

  return (
    <>
      <Label muted>Voice mode</Label>
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <Row icon="wave" label="Reply voice" detail={selectedName} onPress={() => {
          stopPreview();
          setSource(online ? 'Online' : 'Device');
          setPicker('voice');
        }} divider />
        <Row label="Speaking speed" detail={speed} onPress={() => setPicker('speed')} />
      </View>
      <View style={styles.preview}><Pill label={playing !== null ? 'Stop preview' : 'Play voice sample'}
        disabled={!!online && !geminiKey} onPress={() => playing !== null ? stopPreview() : preview(selectedId)} /></View>
      <Label muted>Microphone input</Label>
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        <ToggleRow icon="mic" label="Gemini transcription"
          description={onlineKeys.gemini ? 'Use Gemini for dictation in chat and Memory files. Offline and Incognito use the device recognizer.'
            : 'Connect a Gemini key under Bring your own key to use online transcription.'}
          value={preferences.geminiVoiceInput && !!onlineKeys.gemini} onValueChange={(geminiVoiceInput) => {
            if (onlineKeys.gemini) void update({ geminiVoiceInput });
            else showToast('Connect your Gemini key in Settings first.');
          }} />
      </View>
      <Label kind="small" muted>Dictation adds speech to your draft. Voice mode sends a spoken turn and reads the reply aloud.</Label>
      {picker && <Overlay kind="sheet" scrollableSheet compactSheet={picker === 'speed'} onClose={() => { stopPreview(); setPicker(null); }}
        sheetHeader={(close) => <SheetHeader title={title} closeLabel={`Close ${title.toLowerCase()}`} onClose={() => close()} />}>
        {(close) => picker === 'speed' ? <ModelPreferenceOptions choices={speeds} value={speed} recommended="Normal"
          guidance="Adjust how quickly Lumen reads replies aloud." onSelect={(choice) => {
            void update({ voiceRate: rates[choice] });
            close();
          }} /> : <>
            <View style={[styles.sources, { backgroundColor: colors.card }]}>
              {voiceSources.map((choice) => <Action key={choice} label={`${choice} voices`} selected={source === choice}
                containerStyle={styles.sourceSlot} style={[styles.source, source === choice && { backgroundColor: colors.soft }]}
                onPress={() => { stopPreview(); setSource(choice); }}>
                <Label kind="strong" style={source === choice && { color: colors.accentText }}>{choice}</Label>
              </Action>)}
            </View>
            <ScrollView key={source} style={styles.list} nestedScrollEnabled {...sheetScrollIndicators}
              contentContainerStyle={[styles.options, { paddingBottom: bottom + 18 }]}>
              <Label muted kind="small" style={styles.guidance}>{source === 'Device'
                ? 'These voices come from your device’s text-to-speech settings.'
                : 'Online voices send reply text to Gemini. Offline and Incognito chats use your device’s default voice.'}</Label>
              {unavailable && <Notice icon="key">{onlineKeys.gemini
                ? 'Enable online access to use these voices.' : 'Connect a Gemini key in Bring your own key to use these voices.'}</Notice>}
              <View style={styles.voiceGroup}>
                {voiceChoices.map(({ id, name, description }) => (
                  <View key={id} style={[styles.voiceRow, { backgroundColor: colors.card }]}>
                    <Action label={`${name}, ${description}`} selected={id === selectedId} disabled={unavailable}
                      containerStyle={styles.voiceSlot} highlightColor={colors.button} style={styles.voiceOption} onPress={() => {
                        stopPreview();
                        void update({ voiceId: id });
                        close();
                      }}>
                      <View style={styles.voiceCopy}>
                        <Label numberOfLines={2}>{name}</Label>
                        <Label muted kind="small">{description}</Label>
                      </View>
                      {id === selectedId && <Icon name="check" color={colors.accentText} size={21} />}
                    </Action>
                    <IconButton icon={playing === id ? 'stop' : 'play'} label={`${playing === id ? 'Stop' : 'Preview'} ${name}${id ? `, ${description}` : ''}`}
                      size={44} glyphSize={18} solid={false} highlight disabled={unavailable} onPress={() => preview(id)} />
                  </View>
                ))}
              </View>
            </ScrollView>
          </>}
      </Overlay>}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, overflow: 'hidden' },
  preview: { alignSelf: 'flex-start', marginBottom: 10 },
  sources: { marginHorizontal: 15, flexDirection: 'row', borderRadius: 24, paddingHorizontal: 3, gap: 3 },
  sourceSlot: { flex: 1 },
  source: { borderRadius: 22, marginVertical: 3 },
  list: { flex: 1, minHeight: 0 },
  options: { gap: 10, paddingHorizontal: 15, paddingTop: 10 },
  guidance: { paddingHorizontal: 5 },
  voiceGroup: { borderRadius: 16, overflow: 'hidden', gap: 2 },
  voiceRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 5 },
  voiceSlot: { flex: 1, minWidth: 0 },
  voiceOption: { minHeight: 60, flexDirection: 'row', justifyContent: 'flex-start', gap: 8, paddingHorizontal: 14, paddingVertical: 8 },
  voiceCopy: { flex: 1, gap: 2 },
});
