import { useNetworkState } from 'expo-network';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { ImageJob } from './cloudflare-images';
import { completeImageJob, generatedImage, imageJobRunning, useImageJobStatus } from './image-jobs';
import { useImageExport } from './image-export';
import { ImageLightbox, LightboxImageButton } from './image-lightbox';
import { deleteMedia } from './media-storage';
import { Overlay, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import { RemovalConfirmation } from './removal-confirmation';
import { ReplyThinking } from './reply-thinking';
import { useLumen } from './state';
import { useToast } from './toast-state';
import { Action, Icon, IconButton, Label, Pill, SheetHeader } from './ui';

export function ImageGallery({ openChat, openConnection }: { openChat: () => void; openConnection: () => void }) {
  const { colors, preferences, simulatedOffline, imageConnection, updateImageJobs } = useLumen();
  const showToast = useToast();
  const { exportImage, exporting } = useImageExport();
  const bottom = useSheetBottomInset();
  useImageJobStatus();
  const network = useNetworkState();
  const offline = simulatedOffline || preferences.mode === 'Offline only' || network.isConnected === false || network.isInternetReachable === false;
  const [busy, setBusy] = useState<string>();
  const [removal, setRemoval] = useState<ImageJob>();
  const [selectedId, setSelectedId] = useState<string>();
  const [lightbox, setLightbox] = useState(false);
  const active = useRef<AbortController | null>(null);
  const completed = preferences.imageJobs.filter(({ output }) => !!output);
  const queued = preferences.imageJobs.filter(({ output }) => !output);
  const selected = preferences.imageJobs.find(({ id }) => id === selectedId) ?? removal;
  const image = selected && generatedImage(selected);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { if (offline || !imageConnection) active.current?.abort(); }, [offline, imageConnection]);

  async function sendQueued(job: ImageJob) {
    if (busy || active.current || offline || !imageConnection || imageJobRunning(job.id)) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(job.id);
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 90_000);
    try {
      if (await completeImageJob(imageConnection, job, controller.signal, updateImageJobs)) showToast('Image generated.', 'success');
    } catch (error) {
      if (!controller.signal.aborted) showToast(error instanceof Error ? error.message : 'Image generation failed.', 'error');
    } finally {
      if (timedOut) showToast('Image generation timed out. Your prompt is still queued.', 'error');
      clearTimeout(timeout);
      active.current = null;
      setBusy(undefined);
    }
  }

  async function remove(close: (after?: () => void) => void) {
    if (!removal || busy) return;
    if (imageJobRunning(removal.id)) {
      showToast('This image is being generated. Try again when it finishes.', 'info');
      close();
      return;
    }
    setBusy('remove');
    try {
      if (await updateImageJobs((items) => items.filter(({ id }) => id !== removal.id))) {
        if (removal.output) await deleteMedia(removal.id, removal.output.extension);
        close(() => {
          setSelectedId(undefined);
          showToast(removal.output ? 'Image deleted.' : 'Queued prompt removed.', 'success');
        });
      }
    } catch {
      showToast('Could not remove this item. Try again.', 'error');
    } finally {
      setBusy(undefined);
    }
  }

  function status(job: ImageJob) {
    return job.output?.model ?? (imageJobRunning(job.id) ? (job.reference ? 'Editing image…' : 'Generating image…') : 'Queued');
  }

  function list(jobs: ImageJob[]) {
    return <View style={[styles.list, { backgroundColor: colors.card, borderColor: colors.line }]}>
      {jobs.map((job, index) => <Action key={job.id} label={`View image details: ${job.prompt.slice(0, 120)}`}
        highlightColor={colors.button} onPress={() => setSelectedId(job.id)} style={[styles.row,
          index < jobs.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line }]}>
        <Icon name={job.output ? 'image' : 'file'} size={22} color={colors.accentText} />
        <View style={styles.rowText}>
          <Label kind="strong" numberOfLines={2}>{job.prompt}</Label>
          <Label kind="small" muted>{status(job)}</Label>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Action>)}
    </View>;
  }

  return <>
    {completed.length ? list(completed) : <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <Label kind="strong">No generated images yet</Label>
      <Label muted>Ask Lumen to generate an image in chat. Your results and prompts will appear here.</Label>
      <Pill label="Open chat" onPress={openChat} />
    </View>}
    {!!queued.length && <><Label kind="strong" accessibilityRole="header">Queued prompts</Label>{list(queued)}</>}
    {selected && <Overlay kind="full-sheet" scrollableSheet onClose={() => setSelectedId(undefined)} preventDismiss={!!removal || lightbox || exporting}
      sheetHeader={(close) => <SheetHeader title={image ? 'Image details' : 'Queued prompt'} closeLabel="Close image details" closeDisabled={exporting} onClose={() => close()} />}>
      {(close) => <>
        <ScrollView {...sheetScrollIndicators} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.details, { paddingBottom: bottom + 20 }]}>
          {image && <LightboxImageButton image={image} onOpen={() => setLightbox(true)} />}
          <View style={styles.controls}>
            <View style={styles.model}>
              {imageJobRunning(selected.id) && !image ? <ReplyThinking kind={selected.reference ? 'image-edit' : 'image'} />
                : <Label kind="small" muted>{status(selected)}</Label>}
            </View>
            {image ? <>
              <IconButton icon="download" label="Save image" size={44} disabled={!!busy || exporting} onPress={() => { void exportImage(image, 'save'); }} />
              <IconButton icon="share" label="Share image" size={44} disabled={!!busy || exporting} onPress={() => { void exportImage(image, 'share'); }} />
            </> : active.current && busy === selected.id ? <Pill label="Stop generation" onPress={() => active.current?.abort()} />
              : <Pill label="Send queued prompt" disabled={!!busy || offline || imageJobRunning(selected.id)}
                onPress={() => { if (imageConnection) void sendQueued(selected); else close(openConnection); }} />}
            <IconButton icon="trash" label={image ? 'Delete image' : 'Remove queued prompt'} size={44}
              disabled={!!busy || exporting || imageJobRunning(selected.id)} onPress={() => setRemoval(selected)} />
          </View>
          <Label kind="strong" accessibilityRole="header">Prompt</Label>
          <Label selectable>{selected.prompt}</Label>
        </ScrollView>
        {image && lightbox && <ImageLightbox image={image} onClose={() => setLightbox(false)} />}
        {removal && <Overlay kind="dialog" preventDismiss={busy === 'remove'} onClose={() => setRemoval(undefined)}>
          {(closeConfirmation) => <RemovalConfirmation title={removal.output ? 'Delete this image?' : 'Remove this queued prompt?'}
            description={removal.output ? 'The image will also become unavailable in chats that link to it.' : 'This removes the prompt from the image queue.'}
            confirmLabel="Confirm removal" confirmText="Remove" busy={busy === 'remove'} onCancel={() => closeConfirmation()}
            onConfirm={() => { void remove(closeConfirmation); }} />}
        </Overlay>}
      </>}
    </Overlay>}
  </>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 17, padding: 14, gap: 10 },
  list: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 64 },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  details: { padding: 16, gap: 12 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  model: { flex: 1, minWidth: 125, marginRight: 4 },
});
