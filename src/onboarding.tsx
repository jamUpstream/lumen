import { useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { type OnlineProvider, onlineProviderNames, onlineProviders } from './groq';
import { deviceModels } from './models';
import { OnlineConnectionSheet } from './online-connection';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { Action, Frame, IconButton, Label, Logo, Notice, PageScroll, Pill, Row } from './ui';

const steps = ['What should I call you?', 'Set up online chat', 'Use Lumen offline'] as const;

export function Onboarding({ openModels }: { openModels: () => void }) {
  const { colors, preferences, update, onlineKeys } = useLumen();
  const [name, setName] = useState('');
  const [step, setStep] = useState(0);
  const [provider, setProvider] = useState<OnlineProvider>();
  const { recommended } = deviceModels();
  const connected = onlineProviderNames.some((option) => onlineKeys[option]);

  function move(next: number) {
    Keyboard.dismiss();
    setStep(next);
  }

  async function finish(then?: () => void) {
    if (await update({ name: name.trim(), onboarded: true }, 'Could not finish setup. Try again.')) then?.();
    else void update({ onboarded: false });
  }

  return (
    <Frame header={<View style={styles.progressHeader}>
      <View style={styles.progressRow}>
        {step > 0 && <IconButton icon="back" label="Previous step" size={40} onPress={() => move(step - 1)} />}
        <View style={styles.progressCopy}>
          <Label muted kind="small">Step {step + 1} of {steps.length}</Label>
          <View accessibilityRole="progressbar" accessibilityLabel="Setup progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={step + 1}
            style={[styles.track, { backgroundColor: colors.button }]}>
            <View style={[styles.progress, { width: `${(step + 1) / steps.length * 100}%`, backgroundColor: colors.accent }]} />
          </View>
        </View>
      </View>
    </View>}>
      <PageScroll keyboardAware>
        <View style={styles.content}>
          {step === 0 && <Logo />}
          <Label kind="serif" accessibilityRole="header" style={styles.center}>
            {steps[step]}
          </Label>
          {step === 2 ? (
            <>
              <Notice icon="download">{recommended.tier} · {recommended.name} · {recommended.size}</Notice>
              <Label muted style={styles.center}>Download a model to chat without internet. You can do this any time.</Label>
              <Pill label="Start chatting" accent onPress={() => { void finish(); }} />
              <Pill label="See offline models" onPress={() => { void finish(openModels); }} />
            </>
          ) : step === 1 ? (
            <>
              <Label muted style={styles.center}>Choose a provider and add your own API key. You can connect more providers later in Settings.</Label>
              <View style={[styles.providers, { backgroundColor: colors.card }]}>
                {onlineProviderNames.map((option, index) => (
                  <Row key={option} icon="key" label={onlineProviders[option].name}
                    detail={onlineKeys[option] ? 'Connected' : 'Set up'} divider={index < onlineProviderNames.length - 1}
                    onPress={() => setProvider(option)} />
                ))}
              </View>
              <Pill label={connected ? 'Continue' : 'Skip for now'} accent onPress={() => move(2)} />
            </>
          ) : (
            <>
              <TextInput
                accessibilityLabel="Your name"
                placeholder="Your name"
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                autoComplete="off"
                keyboardAppearance={colors.dark ? 'dark' : 'light'}
                maxLength={40}
                returnKeyType="next"
                value={name}
                onChangeText={setName}
                onSubmitEditing={() => move(1)}
                style={[styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink, backgroundColor: colors.card, borderColor: colors.line }]}
              />
              <Pill label="Continue" onPress={() => move(1)} accent disabled={!name.trim()} />
              <Action label="Skip" onPress={() => { setName(''); move(1); }}><Label muted>Skip</Label></Action>
            </>
          )}
        </View>
      </PageScroll>
      {provider && <OnlineConnectionSheet provider={provider} onClose={() => setProvider(undefined)} />}
    </Frame>
  );
}

const styles = StyleSheet.create({
  progressHeader: { width: '100%', maxWidth: 420, alignSelf: 'center', paddingHorizontal: 18, paddingBottom: 12 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 },
  progressCopy: { flex: 1, gap: 5 },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  progress: { height: '100%', borderRadius: 3 },
  content: { width: '100%', maxWidth: 390, alignSelf: 'center', alignItems: 'center', padding: 14, paddingTop: 32, gap: 18 },
  providers: { width: '100%', borderRadius: 16, overflow: 'hidden' },
  center: { textAlign: 'center' },
  input: {
    width: '100%', minHeight: 52, fontSize: 16,
    borderWidth: 1, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 12,
  },
});
