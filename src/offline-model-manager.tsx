import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { modelAlertsAvailable, replyAlertsAvailable, requestModelAlerts } from './model-alerts';
import { modelPreview } from './model-files';
import { deviceModels, offlineModels, type LocalChatModel, type OfflineModel } from './models';
import { Overlay } from './overlay';
import { RemovalConfirmation } from './removal-confirmation';
import { useLumen } from './state';
import { useErrorToast, useToast } from './toast-state';
import { Icon, Label, Notice, Pill, ToggleRow } from './ui';

export function ModelDownloadAlerts() {
  const { colors, preferences, update } = useLumen();
  const showToast = useToast();
  const [requesting, setRequesting] = useState(false);

  async function toggle(enabled: boolean) {
    if (requesting) return;
    setRequesting(true);
    try {
      if (enabled && !await requestModelAlerts()) {
        showToast('Allow Lumen notifications in device settings to enable download alerts.', 'error');
        return;
      }
      if (await update({ modelDownloadAlerts: enabled }, 'Lumen couldn’t save the alert preference.')) {
        showToast(enabled ? 'Download alerts enabled.' : 'Download alerts turned off.', 'success');
      }
    } catch {
      showToast('Lumen couldn’t open notification settings. Try again.', 'error');
    } finally {
      setRequesting(false);
    }
  }

  if (!modelAlertsAvailable) return <Notice icon="bell">Download alerts are available in the Android app.</Notice>;
  return (
    <>
      <View style={[styles.settings, { backgroundColor: colors.card }]}>
        <ToggleRow icon="bell" label="Model download alerts" description="Get a notification when a download finishes or fails."
          value={preferences.modelDownloadAlerts} onValueChange={(enabled) => { void toggle(enabled); }} />
      </View>
    </>
  );
}

export function ReplyAlerts() {
  const { colors, preferences, setReplyAlerts } = useLumen();
  if (!replyAlertsAvailable) return <Notice icon="bell">Reply notifications are available in the Android app.</Notice>;
  return <View style={[styles.settings, { backgroundColor: colors.card }]}>
    <ToggleRow icon="bell" label="Replies" description="Get notified when replies finish, or when Lumen needs your input."
      value={preferences.replyAlerts} onValueChange={(enabled) => { void setReplyAlerts(enabled); }} />
  </View>;
}

export function ModelManager({ onUseModel }: { onUseModel?: (model: LocalChatModel) => void } = {}) {
  const router = useRouter();
  const { colors, preferences, networkOffline, localModels, update, setModel, select } = useLumen();
  const showToast = useToast();
  const { ram, storage, recommended } = deviceModels();
  const [removing, setRemoving] = useState<OfflineModel>();
  const offline = preferences.mode === 'Offline only' || networkOffline;
  useErrorToast(localModels.loadFailed ? 'Lumen couldn’t open offline model storage.' : undefined);

  return (
    <>
      {modelPreview ? <Notice icon="info">Browser preview · Downloads are simulated. On-device replies run in the Android app.</Notice>
        : <Label muted kind="small">{[
          ram === null ? 'RAM unavailable' : ram.toFixed(1) + ' GB RAM',
          storage === null ? 'Free storage unavailable' : storage.toFixed(1) + ' GB free',
        ].join(' · ')}</Label>}
      {!modelPreview && <Notice icon="check">{storage !== null && storage < recommended.minStorage
        ? 'Free up storage before installing ' + recommended.tier + '.'
        : recommended.tier + ' is recommended for this phone.'}</Notice>}
      {offline && <Notice icon="offline">{networkOffline ? 'Model downloads need an internet connection.' : 'Switch to Auto or Online only to download models.'}</Notice>}
      {!localModels.ready && (localModels.loadFailed
        ? <Pill label="Retry" onPress={() => { void localModels.load(); }} />
        : <Label muted>Checking offline models…</Label>)}
      {localModels.ready && offlineModels.map((model) => {
        const entry = localModels.entries[model.id];
        const active = localModels.busyId === model.id;
        const status = entry?.status;
        const progress = status === 'downloading' || status === 'paused' || status === 'verifying';
        const percent = Math.min(100, Math.floor(100 * (entry?.bytes ?? 0) / model.bytes));
        return (
          <View key={model.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <View style={styles.header}>
              <Icon name={status === 'ready' ? 'check' : 'download'} color={colors.accentText} size={22} />
              <View style={styles.title}>
                <Label kind="strong">{model.tier} · {model.name}</Label>
                <Label muted kind="small">{model.size} · {model.use}</Label>
                {model.id === 'advanced' && <Label muted kind="small">8 GB RAM suggested · {model.minStorage} GB free required</Label>}
              </View>
            </View>
            {progress && <View style={styles.progress}>
              <Label muted kind="small">{status === 'verifying' ? 'Verifying download…'
                : (status === 'paused' ? 'Paused · ' : 'Downloading · ') + percent + '%'}</Label>
              <View accessibilityRole="progressbar" accessibilityLabel={model.tier + ' download'}
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
                style={[styles.track, { backgroundColor: colors.button }]}>
                <View style={[styles.fill, { backgroundColor: colors.accent, width: percent + '%' }]} />
              </View>
            </View>}
            {status === 'ready' && <Label kind="small" style={{ color: colors.accentText }}>
              {modelPreview ? 'Ready in preview' : 'Ready on this device'}
            </Label>}
            <View style={styles.actions}>
              {status === 'downloading' && <Pill label="Pause" disabled={!active} onPress={() => { void localModels.pause(); }} />}
              {status !== 'ready' && status !== 'downloading' && status !== 'verifying' && (
                <Pill label={status === 'paused' ? 'Resume' : status === 'failed' ? 'Retry download' : 'Download'} accent
                  disabled={offline || !!localModels.busyId} onPress={() => { void localModels.download(model); }} />
              )}
              {status === 'ready' && !modelPreview && preferences.mode !== 'Online only' && (
                <Pill label="Use in chat" accent onPress={() => {
                  showToast(`Offline model selected · ${model.choice}`, 'success');
                  if (onUseModel) onUseModel(model.choice);
                  else { setModel(model.choice); select(); router.dismissTo('/'); }
                }} />
              )}
              {(status === 'ready' || status === 'paused' || status === 'failed') && (
                <Pill label="Remove" disabled={!!localModels.busyId} onPress={() => setRemoving(model)} />
              )}
            </View>
          </View>
        );
      })}
      <View style={[styles.settings, { backgroundColor: colors.card }]}>
        <ToggleRow label="Wi-Fi only" icon="offline" description="Use Wi-Fi for model downloads." value={preferences.wifiOnlyDownloads}
          onValueChange={(wifiOnlyDownloads) => { void update({ wifiOnlyDownloads }); }} />
      </View>
      {!modelPreview && <ModelDownloadAlerts />}
      {!!removing && <Overlay kind="dialog" onClose={() => setRemoving(undefined)}>
        {(close) => (
          <RemovalConfirmation title={`Remove ${removing.tier}?`} description="You can download this model again later."
            confirmLabel="Remove model" onCancel={() => close()}
            onConfirm={() => close(() => { void localModels.remove(removing); })} />
        )}
      </Overlay>}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 12 },
  header: { flexDirection: 'row', gap: 11, alignItems: 'center' },
  title: { flex: 1, gap: 2 },
  progress: { gap: 6 },
  track: { height: 5, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  settings: { borderRadius: 14, overflow: 'hidden' },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
});
