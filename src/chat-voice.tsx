import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, FadeIn, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { GeminiDictation, geminiRecordingAvailable } from './gemini-dictation';
import { type Turn, useLumen } from './state';
import { useToast } from './toast-state';
import { Action, Icon, IconButton, Label } from './ui';
import { speakReply, stopSpeaking } from './voice-output';

const enter = FadeIn.duration(160);
const speechRecognition = Platform.OS === 'web' || requireOptionalNativeModule('ExpoSpeechRecognition')
  ? require('expo-speech-recognition') as typeof import('expo-speech-recognition') : undefined;
const systemSpeech = Platform.OS === 'android' && requireOptionalNativeModule('ExpoIntentLauncher')
  ? require('expo-intent-launcher') as typeof import('expo-intent-launcher') : undefined;
export const dictationAvailable = !!speechRecognition;

function WaveBar({ phase, index, color }: { phase: SharedValue<number>; index: number; color: string }) {
  const motion = useAnimatedStyle(() => {
    const angle = phase.get() * 2 * Math.PI;
    const peak = (1 + Math.sin(angle * 2 - index * 0.63)) / 2;
    const envelope = (1 + Math.sin(angle - index * 0.28)) / 2;
    return { transform: [{ scaleY: 0.16 + peak * peak * (0.28 + envelope * 0.56) }] };
  });
  return <Animated.View style={[styles.waveBar, { backgroundColor: color }, motion]} />;
}

function PreviewWaveform({ testID }: { testID: string }) {
  const { colors } = useLumen();
  const reduced = useReducedMotion();
  const phase = useSharedValue(0);
  const [barCount, setBarCount] = useState(24);

  useEffect(() => {
    if (reduced) return;
    phase.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.linear }), -1));
    return () => cancelAnimation(phase);
  }, [phase, reduced]);

  return (
    <View testID={testID} aria-hidden style={styles.waveform}
      onLayout={({ nativeEvent: { layout } }) => setBarCount(Math.max(1, Math.floor(layout.width / 6)))}>
      {Array.from({ length: barCount }, (_, index) => <WaveBar key={index} phase={phase} index={index} color={colors.ink} />)}
    </View>
  );
}

export function appendDictation(draft: string, transcript: string) {
  if (!transcript) return draft;
  return draft + (draft && !/\s$/u.test(draft) ? ' ' : '') + transcript;
}

type DictationProps = {
  offlineOnly: boolean;
  geminiKey?: string;
  cancel: () => void;
  finish: (transcript: string, error?: string) => void;
};

type DictationSession = {
  active: boolean; started: boolean; system: boolean; final: string; partial: string;
  timer?: ReturnType<typeof setTimeout>; fallback?: () => void;
};

export function DictationInput(props: DictationProps) {
  if (props.geminiKey && geminiRecordingAvailable && !props.offlineOnly) {
    return <GeminiDictation apiKey={props.geminiKey} cancel={props.cancel} finish={props.finish} />;
  }
  return speechRecognition ? <ActiveDictationInput {...props} recognition={speechRecognition} /> : (
    <Action label="Back to typing" onPress={() => props.finish('', 'Use the microphone on your keyboard for dictation in Expo Go.')}>
      <Label>Back to typing</Label>
    </Action>
  );
}

function ActiveDictationInput({ offlineOnly, cancel, finish, recognition }: DictationProps & { recognition: NonNullable<typeof speechRecognition> }) {
  const { ExpoSpeechRecognitionModule: speech, useSpeechRecognitionEvent } = recognition;
  const { colors } = useLumen();
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<'starting' | 'listening' | 'finishing' | 'system'>('starting');
  const [transcript, setTranscript] = useState('');
  const result = useRef<DictationSession>({ active: false, started: false, system: false, final: '', partial: '' });
  const callbacks = useRef({ cancel, finish });
  callbacks.current = { cancel, finish };

  function complete(session: DictationSession, text: string, error?: string) {
    if (!session.active) return;
    session.active = false;
    clearTimeout(session.timer);
    if (session.started) speech.abort();
    session.started = false;
    callbacks.current.finish(text, error);
  }

  useSpeechRecognitionEvent('start', () => {
    if (!result.current.active || result.current.system) return;
    clearTimeout(result.current.timer);
    setPhase('listening');
  });
  useSpeechRecognitionEvent('result', ({ results, isFinal }) => {
    if (!result.current.active || result.current.system) return;
    const text = results[0]?.transcript.trim() ?? '';
    if (!text) return;
    result.current.partial = text;
    if (isFinal) result.current.final = text;
    setTranscript(text);
  });
  useSpeechRecognitionEvent('end', () => {
    const session = result.current;
    if (!session.active || session.system) return;
    session.started = false;
    const text = session.final || session.partial;
    complete(session, text, text ? undefined : 'No speech was detected. Try dictating again.');
  });
  useSpeechRecognitionEvent('error', ({ error }) => {
    const session = result.current;
    if (!session.active || session.system) return;
    if (session.final || session.partial) {
      complete(session, session.final || session.partial);
      return;
    }
    if (session.fallback && ['service-not-allowed', 'client', 'language-not-supported'].includes(error)) {
      session.fallback();
      return;
    }
    const message = error === 'not-allowed' ? 'Allow microphone access in Settings to use dictation.'
      : error === 'audio-capture' ? 'The microphone is unavailable. Close any other app using it and try again.'
        : error === 'no-speech' || error === 'speech-timeout' ? 'No speech was detected. Try dictating again.'
          : error === 'network' ? 'Your speech service needs an internet connection.'
            : offlineOnly ? 'Install an offline speech language on this device to use offline dictation.'
              : 'Dictation couldn’t start. Try the microphone on your keyboard.';
    complete(session, '', message);
  });

  useEffect(() => {
    const session: DictationSession = { active: true, started: false, system: false, final: '', partial: '' };
    result.current = session;
    async function openSystemSpeech() {
      if (!systemSpeech || !session.active || session.system) return;
      session.system = true;
      clearTimeout(session.timer);
      if (session.started) speech.abort();
      session.started = false;
      setPhase('system');
      try {
        const response = await systemSpeech.startActivityAsync('android.speech.action.RECOGNIZE_SPEECH', { extra: {
          'android.speech.extra.LANGUAGE_MODEL': 'free_form', 'android.speech.extra.MAX_RESULTS': 1,
        } });
        if (!session.active) return;
        if (response.resultCode === systemSpeech.ResultCode.Canceled) {
          session.active = false;
          callbacks.current.cancel();
          return;
        }
        const values = (response.extra as Record<string, unknown> | undefined)?.['android.speech.extra.RESULTS'];
        const text = Array.isArray(values) && typeof values[0] === 'string' ? values[0].trim() : '';
        complete(session, text, text ? undefined : 'No speech was detected. Try dictating again.');
      } catch {
        complete(session, '', 'Your phone has no available speech service. Try the microphone on your keyboard.');
      }
    }
    if (systemSpeech && !offlineOnly) session.fallback = () => { void openSystemSpeech(); };
    async function start() {
      const available = offlineOnly ? speech.supportsOnDeviceRecognition()
        && (Platform.OS !== 'android' || Number(Platform.Version) >= 33) : speech.isRecognitionAvailable();
      if (!available) {
        if (session.fallback) session.fallback();
        else complete(session, '', offlineOnly ? 'Offline dictation needs a supported on-device speech service and language.'
          : 'Speech recognition is unavailable here. Try the microphone on your keyboard.');
        return;
      }
      const permission = Platform.OS === 'android' || offlineOnly
        ? await speech.requestMicrophonePermissionsAsync() : await speech.requestPermissionsAsync();
      if (!session.active) return;
      if (!permission.granted) {
        complete(session, '', 'Allow microphone access in device or browser settings to use dictation.');
        return;
      }
      const locale = Intl.DateTimeFormat().resolvedOptions().locale;
      const servicePackage = Platform.OS === 'android' && !offlineOnly && !speech.getDefaultRecognitionService().packageName
        ? speech.getSpeechRecognitionServices()[0] : undefined;
      session.started = true;
      session.timer = setTimeout(() => {
        if (session.fallback) session.fallback();
        else complete(session, '', 'Dictation took too long to start. Try again.');
      }, 9000);
      speech.start({ lang: locale, interimResults: true, requiresOnDeviceRecognition: offlineOnly, continuous: false,
        maxAlternatives: 1, androidRecognitionServicePackage: servicePackage });
    }
    void start().catch(() => complete(session, '', 'Dictation couldn’t start. Check your microphone and try again.'));
    function stopSession() {
      session.active = false;
      clearTimeout(session.timer);
      if (session.started) {
        session.started = false;
        speech.abort();
      }
    }
    const state = AppState.addEventListener('change', (status) => {
      if (status === 'background' && session.active && !session.system) {
        stopSession();
        callbacks.current.cancel();
      }
    });
    return () => { state.remove(); stopSession(); };
  }, [offlineOnly]);

  function stop() {
    if (phase !== 'listening') return;
    setPhase('finishing');
    const session = result.current;
    session.timer = setTimeout(() => {
      const text = session.final || session.partial;
      complete(session, text, text ? undefined : 'No speech was detected. Try dictating again.');
    }, 2500);
    speech.stop();
  }

  return (
    <Animated.View entering={reduced ? undefined : enter} style={styles.dictation}>
      <IconButton icon="close" label="Cancel dictation" size={36} glyphSize={22} onPress={cancel} />
      <View style={styles.dictationStatus}>
        <Label muted kind="small" accessibilityLiveRegion="polite">
          {phase === 'starting' ? 'Starting dictation…' : phase === 'system' ? 'Using Android dictation…'
            : phase === 'finishing' ? 'Transcribing…' : 'Listening…'}
        </Label>
        {!!transcript && <Label numberOfLines={2}>{transcript}</Label>}
        {!transcript && phase === 'listening' && <PreviewWaveform testID="dictation-waveform" />}
      </View>
      <Action label="Stop dictation" onPress={stop} disabled={phase !== 'listening'} containerStyle={styles.controlTarget}
        style={[styles.stopControl, { backgroundColor: colors.button }]}>
        <View style={[styles.stopGlyph, { backgroundColor: colors.ink }]} aria-hidden />
      </Action>
    </Animated.View>
  );
}

export function ChatVoicePanel({ attach, pickModel, end, active, offlineOnly, waiting, reply, geminiKey, onTranscript }: {
  attach: () => void; pickModel: () => void; end: () => void; active: boolean; offlineOnly: boolean;
  waiting: boolean; reply?: Turn; geminiKey?: string; onTranscript: (text: string) => void;
}) {
  const { colors, model, onlineKeys, preferences } = useLumen();
  const showToast = useToast();
  const reduced = useReducedMotion();
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const played = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!active) {
      setListening(false);
      setSpeaking(false);
      stopSpeaking();
      return;
    }
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'background') {
        setListening(false);
        setSpeaking(false);
        stopSpeaking();
      }
    });
    return () => { subscription.remove(); stopSpeaking(); };
  }, [active]);

  useEffect(() => {
    if (!active || waiting || !reply?.answer || reply.failed || reply.stopped || reply.generating
      || played.current === reply.id || (AppState.currentState && AppState.currentState !== 'active')) return;
    played.current = reply.id;
    setSpeaking(true);
    speakReply(reply.answer, preferences.voiceId, preferences.voiceRate, () => setSpeaking(false), (message) => {
      setSpeaking(false);
      showToast(message ?? 'Could not play this reply. You can still read it in chat.', 'error');
    }, { geminiKey: offlineOnly ? undefined : onlineKeys.gemini ?? undefined, deviceFallback: true });
  }, [active, waiting, reply, preferences.voiceId, preferences.voiceRate, offlineOnly, onlineKeys.gemini, showToast]);

  function finish(text: string, error?: string) {
    setListening(false);
    if (error) showToast(error, 'error');
    else if (text) onTranscript(text);
  }

  return (
    <Animated.View entering={reduced ? undefined : enter} style={styles.voice}>
      <View style={styles.voiceStatus}>
        <Label kind="strong" accessibilityRole="header">Voice mode</Label>
        {listening && active ? <View style={styles.voiceInput}>
          <DictationInput offlineOnly={offlineOnly} geminiKey={geminiKey} cancel={() => setListening(false)} finish={finish} />
        </View> : <>
          <IconButton icon={speaking ? 'close' : 'mic'} label={speaking ? 'Stop speaking' : 'Start speaking'} size={50} glyphSize={23}
            disabled={waiting || !active} accent={speaking} onPress={() => {
              if (speaking) {
                stopSpeaking();
                setSpeaking(false);
              } else setListening(true);
            }} />
          <Label muted kind="small" style={styles.center} accessibilityLiveRegion="polite">
            {waiting ? 'Waiting for a reply…' : speaking ? 'Reading the reply aloud…' : 'Tap the microphone to speak'}
          </Label>
        </>}
      </View>
      <View style={[styles.voiceControls, { borderTopColor: colors.line }]}>
        <IconButton icon="plus" label="Attach" onPress={attach} size={40} />
        <Action label={'Model: ' + model} onPress={pickModel} containerStyle={styles.modelTarget}
          style={[styles.model, { backgroundColor: colors.button }]}>
          <Label numberOfLines={1} style={styles.modelText}>{model}</Label>
          <Icon name="down" size={13} />
        </Action>
        <IconButton icon="close" label="End voice mode" onPress={end} size={40} accent />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dictation: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  dictationStatus: { flex: 1, minWidth: 0, gap: 3, paddingVertical: 5 },
  waveform: { height: 20, alignItems: 'center', justifyContent: 'space-between', flexDirection: 'row', overflow: 'hidden' },
  waveBar: { width: 3, height: 20, borderRadius: 2 },
  controlTarget: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  stopControl: { width: 36, height: 36, minHeight: 36, borderRadius: 18 },
  stopGlyph: { width: 12, height: 12, borderRadius: 3 },
  voice: { gap: 12, padding: 8 },
  voiceStatus: { alignItems: 'center', gap: 5, paddingVertical: 4 },
  voiceInput: { width: '100%' },
  center: { textAlign: 'center' },
  voiceControls: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  modelTarget: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  model: { flexDirection: 'row', gap: 6, minWidth: 44, maxWidth: '100%', borderRadius: 22, paddingHorizontal: 12 },
  modelText: { flexShrink: 1 },
});
