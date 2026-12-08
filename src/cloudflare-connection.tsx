import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { imageCredentials, validateImageConnection } from './cloudflare-images';
import { ConnectionButtons, ConnectionCard, ConnectionField, ConnectionGuide } from './connection-form';
import { ImageModelOptions } from './model-preference-options';
import { Overlay } from './overlay';
import { RemovalConfirmation } from './removal-confirmation';
import { useLumen } from './state';
import { useToast } from './toast-state';
import { Action, Label, Notice, Pill, Row, SheetHeader } from './ui';

const dashboard = 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai';
export function CloudflareConnection({ pickImageModel }: { pickImageModel?: () => void } = {}) {
  const { colors, preferences, networkOffline, imageConnection, saveImageConnection } = useLumen();
  const showToast = useToast();
  const offline = networkOffline || preferences.mode === 'Offline only';
  const [account, setAccount] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [modelSheet, setModelSheet] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);
  useEffect(() => { if (offline) active.current?.abort(); }, [offline]);

  async function connect() {
    if (busy || active.current || offline) return;
    const connection = imageCredentials(account, token);
    if (!connection) { showToast('Enter your Cloudflare Account ID and Workers AI token.', 'error'); return; }
    Keyboard.dismiss();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      await validateImageConnection(connection, controller.signal);
      if (controller.signal.aborted) return;
      await saveImageConnection(connection);
      setToken('');
      setAccount('');
      showToast('Cloudflare connected.', 'success');
    } catch (error) {
      if (active.current === controller) {
        showToast(controller.signal.aborted ? 'Cloudflare connection check stopped.' : error instanceof Error ? error.message : 'Cloudflare could not be connected.', 'error');
      }
    } finally {
      clearTimeout(timeout);
      active.current = null;
      setBusy(false);
    }
  }

  async function remove(close: (after?: () => void) => void) {
    if (busy || !imageConnection) return;
    setBusy(true);
    try {
      await saveImageConnection();
      setAccount('');
      setToken('');
      close(() => showToast('Cloudflare disconnected.', 'success'));
    } catch {
      showToast('Could not remove the Cloudflare connection. Try again.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <ConnectionCard>
      <Label kind="strong">{imageConnection ? 'Connected' : 'Connect to Cloudflare'}</Label>
      <Label muted>Cloudflare receives your image prompts and any generated image you ask to edit.</Label>
      <ConnectionGuide title="Get an API token and Account ID"
        instructions="In Workers AI, choose Use REST API. Create a Workers AI API Token and copy the Account ID listed there."
        label="Open Cloudflare Workers AI" url={dashboard} error="Could not open the Cloudflare dashboard." />
      <Label muted kind="small">Paste both values below, then choose Validate and save connection.</Label>
      <Label muted kind="small">{Platform.OS === 'web'
        ? 'The token stays in this tab until you reload or close it. Lumen’s web server forwards it to Cloudflare when you connect or generate images.'
        : 'Lumen stores your token in your phone’s secure storage.'}</Label>
      <ConnectionField label="Cloudflare Account ID" placeholder="Enter your Cloudflare Account ID" value={account}
        onChangeText={setAccount} busy={busy} maxLength={64} />
      <ConnectionField label="Cloudflare API token" placeholder={imageConnection ? 'Enter a replacement token' : 'Enter your Workers AI API token'}
        value={token} onChangeText={setToken} secret busy={busy} onSubmit={() => { void connect(); }} />
      <ConnectionButtons>
        <Pill label={busy && active.current ? 'Checking connection…' : 'Validate and save connection'} accent
          disabled={busy || offline || !account.trim() || !token.trim()} onPress={() => { void connect(); }} />
        {imageConnection && <Action label="Remove Cloudflare connection" disabled={busy} onPress={() => {
          Keyboard.dismiss();
          setRemoving(true);
        }}>
          <Label style={{ color: colors.dangerText }}>Remove connection</Label>
        </Action>}
      </ConnectionButtons>
    </ConnectionCard>
    {offline && <Notice icon="offline">Online access is off. Enable it to validate the connection.</Notice>}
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
    {removing && <Overlay kind="dialog" preventDismiss={busy} onClose={() => setRemoving(false)}>
      {(close) => <RemovalConfirmation title="Remove Cloudflare connection?" description="You can reconnect from Bring your own key."
        confirmLabel="Confirm removal" confirmText="Remove connection" busy={busy} onCancel={() => close()} onConfirm={() => { void remove(close); }} />}
    </Overlay>}
  </>;
}

const styles = StyleSheet.create({
  modelRow: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
});
