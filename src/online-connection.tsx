import { type FocusEvent as WebFocusEvent, useEffect, useRef, useState } from 'react';
import { type FocusEvent, Keyboard, Linking, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { CloudflareConnection } from './cloudflare-connection';
import { onlineErrorMessage, onlineProviderNames, onlineProviders, type OnlineProvider, validateOnlineKey } from './groq';
import { ImageModelOptions } from './model-preference-options';
import { OnlineConsent } from './online-consent';
import { Overlay, sheetScrollIndicators } from './overlay';
import { RemovalConfirmation } from './removal-confirmation';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { useErrorToast, useToast } from './toast-state';
import { Action, Icon, IconButton, Label, Notice, Pill, Row, SheetHeader } from './ui';

export function OnlineConnection({ provider }: { provider: OnlineProvider }) {
  const { colors, preferences, simulatedOffline, onlineKeys, saveOnlineKey, onlineStorageError, groqUsage } = useLumen();
  const showToast = useToast();
  const savedKey = onlineKeys[provider];
  const { name, keysPage, keyAction } = onlineProviders[provider];
  const accountName = provider === 'gemini' ? 'Google AI Studio' : name;
  const [draft, setDraft] = useState('');
  const [keyVisible, setKeyVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const validation = useRef<AbortController | null>(null);
  const offline = preferences.mode === 'Offline only' || simulatedOffline;
  useErrorToast(onlineStorageError[provider] ? 'Secure storage could not be opened. Check that you’re using the latest Lumen build.' : undefined);

  useEffect(() => () => {
    validation.current?.abort();
    validation.current = null;
  }, []);

  function handleKeyFieldBlur(event: FocusEvent) {
    const { currentTarget, relatedTarget } = event as unknown as WebFocusEvent<HTMLElement>;
    if (!currentTarget.contains(relatedTarget)) setKeyVisible(false);
  }

  async function save() {
    const key = draft.trim();
    if (!key || busy || offline) return;
    setKeyVisible(false);
    Keyboard.dismiss();
    setBusy(true);
    const attempt = new AbortController();
    validation.current = attempt;
    const timeout = setTimeout(() => attempt.abort(), 15000);
    try {
      await validateOnlineKey(provider, key, attempt.signal);
      if (attempt.signal.aborted) return;
      try {
        await saveOnlineKey(provider, key);
        setDraft('');
        showToast(`${name} is connected.`, 'success');
      } catch {
        showToast('Could not save the key securely. Check that you’re using the latest Lumen build.', 'error');
      }
    } catch (error) {
      if (validation.current === attempt) {
        showToast(attempt.signal.aborted ? `${name}’s key check timed out. Try again.` : onlineErrorMessage(error, provider), 'error');
      }
    } finally {
      clearTimeout(timeout);
      validation.current = null;
      setBusy(false);
    }
  }

  async function remove(close: (after?: () => void) => void) {
    if (busy || !savedKey) return;
    setBusy(true);
    try {
      await saveOnlineKey(provider, null);
      setDraft('');
      close(() => showToast(`${name} key removed.`, 'success'));
    } catch {
      showToast(`Could not remove the ${name} key. Try again.`, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
        <Label kind="strong">{savedKey ? 'Connected' : `Connect to ${name}`}</Label>
        <Label muted>Online replies send your message, recent chat context, and relevant saved memories to {name}. In long chats, {name} may summarize earlier messages.
          {provider === 'openrouter' && ' Lumen uses its Free Models Router.'}</Label>
        <View style={[styles.guide, { borderColor: colors.line, backgroundColor: colors.panel }]}>
          <Label kind="strong" accessibilityRole="header">Get an API key</Label>
          <Label muted kind="small">Sign in to {accountName}, choose {keyAction}, and name the key Lumen. Copy the key when it’s shown.</Label>
          <Action label={`Open ${name} API keys`} onPress={() => {
            Keyboard.dismiss();
            void Linking.openURL(keysPage).catch(() => showToast(`Open ${keysPage} in your browser to create a key.`, 'error'));
          }} containerStyle={styles.guideLink} style={styles.guideAction} highlightColor={colors.button}>
            <Icon name="key" size={16} color={colors.accentText} />
            <Label kind="strong" style={{ color: colors.accentText }}>Open {name} API keys</Label>
            <Icon name="chevron" size={14} color={colors.accentText} />
          </Action>
        </View>
        <Label muted kind="small">Paste the key below, then choose Validate and save key.</Label>
        <Label muted kind="small">{Platform.OS === 'web' ? 'The browser keeps your key until you reload or close this tab.' : 'Lumen stores your key in your phone’s secure storage.'}</Label>
        <View style={[styles.keyField, { borderColor: colors.line, backgroundColor: colors.panel }]}
          onBlur={Platform.OS === 'web' ? handleKeyFieldBlur : undefined}>
          <TextInput accessibilityLabel={`${name} API key`} placeholder={savedKey ? 'Enter a replacement key' : `Enter your ${name} API key`}
            placeholderTextColor={colors.muted} value={draft} onChangeText={(text) => {
              setDraft(text);
              if (!text) setKeyVisible(false);
            }}
            secureTextEntry={!keyVisible} autoCapitalize="none" autoCorrect={false} autoComplete="off" editable={!busy} maxLength={256}
            onBlur={Platform.OS === 'web' ? undefined : () => setKeyVisible(false)}
            returnKeyType="done" onSubmitEditing={() => { void save(); }} keyboardAppearance={colors.dark ? 'dark' : 'light'}
            style={[styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink }]} />
          {!!draft && <IconButton icon={keyVisible ? 'eyeOff' : 'eye'} label={`${keyVisible ? 'Hide' : 'Show'} ${name} API key`}
            size={44} glyphSize={19} solid={false} highlight disabled={busy} onPress={() => setKeyVisible((visible) => !visible)} />}
        </View>
        <View style={styles.buttons}>
          <Pill label={busy && validation.current ? 'Checking key…' : 'Validate and save key'} accent
            disabled={busy || offline || !draft.trim()} onPress={() => { void save(); }} />
          {savedKey && <Action label={`Remove ${name} key`} disabled={busy} onPress={() => {
            setKeyVisible(false);
            Keyboard.dismiss();
            setConfirmRemove(true);
          }}>
            <Label style={{ color: colors.dangerText }}>Remove key</Label>
          </Action>}
        </View>
      </View>
      {offline && <Notice icon="offline">Online access is off. Enable it to validate a key.</Notice>}
      {provider === 'groq' && groqUsage && (groqUsage.remainingRequests !== undefined || groqUsage.remainingTokens !== undefined || groqUsage.totalTokens !== undefined) && (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Label kind="strong">Last Groq request</Label>
          {groqUsage.totalTokens !== undefined && <Label>{groqUsage.totalTokens.toLocaleString()} tokens used</Label>}
          {groqUsage.remainingRequests !== undefined && <Label muted>{groqUsage.remainingRequests.toLocaleString()} requests remaining today</Label>}
          {groqUsage.remainingTokens !== undefined && <Label muted>{groqUsage.remainingTokens.toLocaleString()} tokens remaining this minute</Label>}
        </View>
      )}
      {confirmRemove && <Overlay kind="dialog" onClose={() => setConfirmRemove(false)} preventDismiss={busy}>
        {(close) => (
          <RemovalConfirmation title={`Remove ${name} key?`}
            description={`You’ll need to save a key again to get online replies from ${name}.`}
            confirmLabel={`Confirm remove ${name} key`} confirmText="Remove key" busy={busy}
            onCancel={() => close()} onConfirm={() => { void remove(close); }} />
        )}
      </Overlay>}
    </>
  );
}

export type KeyProvider = OnlineProvider | 'cloudflare';

export function ProviderConnections({ onSelect }: { onSelect: (provider: KeyProvider) => void }) {
  const { colors, onlineKeys, imageConnection } = useLumen();
  return (
    <>
      <Label muted>Connect your own API keys for online chat and image generation.</Label>
      <View style={[styles.providerList, { backgroundColor: colors.card }]}>
        {onlineProviderNames.map((provider) => (
          <Row key={provider} icon="key" label={`${onlineProviders[provider].name} connection`}
            detail={onlineKeys[provider] ? 'Connected' : 'Set up'} onPress={() => onSelect(provider)}
            divider />
        ))}
        <Row icon="image" label="Cloudflare connection" detail={imageConnection ? 'Connected' : 'Set up'} onPress={() => onSelect('cloudflare')} />
      </View>
    </>
  );
}

export function OnlineConnectionSheet({ provider: initialProvider, onClose }: { provider?: KeyProvider; onClose: () => void }) {
  const [selectedProvider, setSelectedProvider] = useState<KeyProvider>();
  const [pickingImageModel, setPickingImageModel] = useState(false);
  const provider = initialProvider ?? selectedProvider;
  const title = pickingImageModel ? 'Image model' : provider === 'cloudflare' ? 'Cloudflare connection' : provider ? `${onlineProviders[provider].name} connection` : 'Bring your own key';

  function back() {
    if (pickingImageModel) { setPickingImageModel(false); return true; }
    if (!selectedProvider) return false;
    Keyboard.dismiss();
    setSelectedProvider(undefined);
    return true;
  }

  return (
    <Overlay kind="sheet" scrollableSheet compactSheet={pickingImageModel} sheetHeightFraction={provider ? undefined : 0.52} keyboardAware
      backKeepsSheetOpen={pickingImageModel || !!selectedProvider} onClose={onClose} onBack={back}
      sheetHeader={(close) => <SheetHeader title={title} closeLabel={`Close ${title}`} onClose={() => close()}
        back={pickingImageModel || selectedProvider ? back : undefined} backLabel={pickingImageModel ? 'Back to Cloudflare connection' : 'Back to Bring your own key'} />}>
      {() => <>
        <ScrollView key={provider ?? 'providers'} style={[styles.sheetList, pickingImageModel && { display: 'none' }]}
          contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" nestedScrollEnabled {...sheetScrollIndicators}>
          {provider === 'cloudflare' ? <CloudflareConnection pickImageModel={() => { Keyboard.dismiss(); setPickingImageModel(true); }} />
            : provider ? <OnlineConnection provider={provider} /> : <ProviderConnections onSelect={setSelectedProvider} />}
        </ScrollView>
        {pickingImageModel && <ImageModelOptions onDone={() => setPickingImageModel(false)} />}
      </>}
    </Overlay>
  );
}

export function IncognitoOnlineConsent({ provider, onClose, onContinue }: { provider: OnlineProvider; onClose: () => void; onContinue: () => void }) {
  const { name } = onlineProviders[provider];
  return <OnlineConsent title={`Use ${name} in Incognito?`} item={{ icon: 'ghost', label: 'Incognito chat' }}
    detail={`${name} receives context from this chat and may summarize older messages. Lumen keeps this chat and its summaries out of local history.`}
    confirmLabel="Continue online" onClose={onClose} onConfirm={onContinue} />;
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 10 },
  providerList: { borderRadius: 14, overflow: 'hidden' },
  sheetList: { flex: 1, minHeight: 0 },
  sheetContent: { gap: 12, paddingHorizontal: 16, paddingBottom: 24 },
  keyField: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingRight: 2 },
  input: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 16, paddingHorizontal: 12 },
  guide: { paddingHorizontal: 12, paddingTop: 11, paddingBottom: 3, gap: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  guideLink: { alignSelf: 'flex-start', maxWidth: '100%' },
  guideAction: { minHeight: 44, flexDirection: 'row', gap: 7, paddingHorizontal: 4, borderRadius: 10 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
});
