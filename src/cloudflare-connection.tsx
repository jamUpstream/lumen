import { useNetworkState } from 'expo-network';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Linking, Platform, StyleSheet, TextInput, View } from 'react-native';
import { imageCredentials, validateImageConnection } from './cloudflare-images';
import { ImageModelOptions } from './model-preference-options';
import { Overlay } from './overlay';
import { RemovalConfirmation } from './removal-confirmation';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { useToast } from './toast-state';
import { IconButton, Label, Notice, Pill, Row, SheetHeader } from './ui';

const dashboard = 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai';
export function CloudflareConnection({ pickImageModel }: { pickImageModel?: () => void } = {}) {
  const { colors, preferences, simulatedOffline, imageConnection, saveImageConnection } = useLumen();
  const showToast = useToast();
  const network = useNetworkState();
  const offline = simulatedOffline || preferences.mode === 'Offline only' || network.isConnected === false || network.isInternetReachable === false;
  const [account, setAccount] = useState('');
  const [token, setToken] = useState('');
  const [reveal, setReveal] = useState(false);
  const [connectOpen, setConnectOpen] = useState(!imageConnection);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [modelSheet, setModelSheet] = useState(false);
  const active = useRef<AbortController | null>(null);
  const inputStyle = [styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink, backgroundColor: colors.panel, borderColor: colors.line }];

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { if (offline) active.current?.abort(); }, [offline]);

  async function connect() {
    if (busy || active.current || offline) return;
    const connection = imageCredentials(account, token);
    if (!connection) { showToast('Enter your Cloudflare Account ID and Workers AI token.', 'error'); return; }
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setReveal(false);
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      await validateImageConnection(connection, controller.signal);
      if (controller.signal.aborted) return;
      await saveImageConnection(connection);
      setToken('');
      setAccount('');
      setConnectOpen(false);
      showToast('Cloudflare connected.', 'success');
    } catch (error) {
      showToast(controller.signal.aborted ? 'Cloudflare connection check stopped.' : error instanceof Error ? error.message : 'Cloudflare could not be connected.', 'error');
    } finally {
      clearTimeout(timeout);
      active.current = null;
      setBusy(false);
    }
  }

  async function remove(close: (after?: () => void) => void) {
    if (busy) return;
    setBusy(true);
    try {
      await saveImageConnection();
      setConnectOpen(true);
      close(() => showToast('Cloudflare disconnected.', 'success'));
    } catch {
      showToast('Could not remove the Cloudflare connection. Try again.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return <>
  <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
    <Label kind="strong">{imageConnection ? 'Connected' : 'Connect Cloudflare Workers AI'}</Label>
    <Label muted>Cloudflare receives image prompts and the generated image you ask to edit.</Label>
    {connectOpen ? <>
      <Label kind="small" muted>In Workers AI, choose Use REST API. Create a Workers AI API Token and copy the Account ID shown there.</Label>
      <Pill label="Open Cloudflare Workers AI" onPress={() => { void Linking.openURL(dashboard).catch(() => showToast('Could not open the Cloudflare dashboard.', 'error')); }} />
      <TextInput accessibilityLabel="Cloudflare Account ID" placeholder="Account ID" placeholderTextColor={colors.muted} value={account}
        onChangeText={setAccount} autoCapitalize="none" autoCorrect={false} maxLength={64} editable={!busy} style={inputStyle} />
      <View style={styles.tokenRow}>
        <TextInput accessibilityLabel="Cloudflare API token" placeholder="Workers AI API token" placeholderTextColor={colors.muted} value={token}
          onChangeText={setToken} autoCapitalize="none" autoCorrect={false} secureTextEntry={!reveal} maxLength={256}
          editable={!busy} style={[inputStyle, styles.tokenField]} />
        {!!token && <IconButton icon={reveal ? 'eyeOff' : 'eye'} label={reveal ? 'Hide Cloudflare token' : 'Show Cloudflare token'}
          solid={false} onPress={() => setReveal((value) => !value)} size={44} />}
      </View>
      {offline && <Notice icon="offline">Cloudflare setup needs an internet connection.</Notice>}
      <Pill label={busy ? 'Checking connection…' : 'Validate Cloudflare connection'} accent
        disabled={busy || offline || !account.trim() || !token.trim()} onPress={() => { void connect(); }} />
      <Label kind="small" muted>{Platform.OS === 'web' ? 'The token stays in this tab until you reload or close it. Lumen’s web server forwards it to Cloudflare when you connect or generate images.' : 'The token is stored securely on this device.'}</Label>
    </> : <View style={styles.controls}>
      <Pill label="Change connection" disabled={busy} onPress={() => setConnectOpen(true)} />
      <Pill label="Remove Cloudflare connection" disabled={busy} onPress={() => setRemoving(true)} />
    </View>}
    {removing && <Overlay kind="dialog" preventDismiss={busy} onClose={() => setRemoving(false)}>
      {(close) => <RemovalConfirmation title="Remove Cloudflare connection?" description="You can reconnect from Bring your own key."
        confirmLabel="Confirm removal" confirmText="Remove" busy={busy} onCancel={() => close()} onConfirm={() => { void remove(close); }} />}
    </Overlay>}
  </View>
  <View style={[styles.modelRow, { backgroundColor: colors.card, borderColor: colors.line }]}>
    <Row icon="image" label="Image model" detail={preferences.imageModel} onPress={pickImageModel ?? (() => {
      Keyboard.dismiss();
      setModelSheet(true);
    })} />
  </View>
  {modelSheet && <Overlay kind="sheet" scrollableSheet compactSheet onClose={() => setModelSheet(false)}
    sheetHeader={(close) => <SheetHeader title="Image model" closeLabel="Close image model" onClose={() => close()} />}>
    {(close) => <ImageModelOptions onDone={() => close()} />}
  </Overlay>}
  </>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 17, padding: 14, gap: 10 },
  modelRow: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 12, fontSize: 15, paddingHorizontal: 12, paddingVertical: 10 },
  tokenRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tokenField: { flex: 1, minWidth: 0 },
});
