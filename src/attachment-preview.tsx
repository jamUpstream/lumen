import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { ImageLightbox, LightboxImageButton } from './image-lightbox';
import type { ChatAttachment, DocumentAttachment, ImageAttachment } from './media';
import { Overlay, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import { type PdfPage, renderPdfPage } from './pdf-page';
import { useLumen } from './state';
import { Action, Icon, IconButton, Label, SheetHeader } from './ui';

export function AttachmentPreview({ attachment, onClose }: { attachment: ChatAttachment; onClose: () => void }) {
  const [lightbox, setLightbox] = useState<ImageAttachment>();
  const bottom = useSheetBottomInset();

  return <Overlay kind="full-sheet" scrollableSheet preventDismiss={!!lightbox} onClose={onClose} sheetHeader={(close) => (
    <SheetHeader title={attachment.name} closeLabel="Close attachment" onClose={() => close()} />
  )}>
    {() => <>
      {attachment.kind === 'document' && attachment.pdf
        ? <PdfAttachmentPreview attachment={attachment} onOpenPage={setLightbox} />
        : <ScrollView {...sheetScrollIndicators} contentContainerStyle={[styles.preview, { paddingBottom: bottom + 18 }]}>
          {attachment.kind === 'image' ? <LightboxImageButton image={attachment} onOpen={() => setLightbox(attachment)} /> : <>
            {/\.pdf$/iu.test(attachment.name) && <Label muted kind="small">Attach this PDF again to open its original pages.</Label>}
            {attachment.excerpt && <Label kind="small" muted>Only the extracted excerpt below is included.</Label>}
            <Label selectable>{attachment.text}</Label>
          </>}
        </ScrollView>}
      {lightbox && <ImageLightbox image={lightbox} onClose={() => setLightbox(undefined)} />}
    </>}
  </Overlay>;
}

function PdfAttachmentPreview({ attachment, onOpenPage }: { attachment: DocumentAttachment; onOpenPage: (page: ImageAttachment) => void }) {
  const { colors } = useLumen();
  const bottom = useSheetBottomInset();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ number: number; image?: PdfPage; error?: string }>();
  const current = result?.number === page ? result : undefined;
  const pageCount = result?.image?.pageCount;

  useEffect(() => {
    let active = true;
    void renderPdfPage(attachment, page).then((image) => {
      if (active) setResult({ number: page, image });
    }, (error: unknown) => {
      if (active) setResult({ number: page, error: error instanceof Error && error.message === 'PDF preview is unavailable on this device.'
        ? error.message : 'Could not display this PDF page.' });
    });
    return () => { active = false; };
  }, [attachment, page]);

  const image = current?.image;
  return <>
    <ScrollView key={page} {...sheetScrollIndicators} contentContainerStyle={styles.preview}>
      {image ? <Action label={`Open PDF page ${page} in lightbox`} style={styles.pageAction} onPress={() =>
        onOpenPage({ kind: 'image', id: attachment.id, name: `${attachment.name} · Page ${page}`, extension: 'jpeg', inline: image.uri })}>
        <Image accessibilityLabel={`PDF page ${page}`} source={{ uri: image.uri }} resizeMode="contain"
          style={[styles.page, { aspectRatio: image.aspectRatio }]} />
        <View style={[styles.expand, { backgroundColor: colors.button }]}><Icon name="expand" size={16} /></View>
      </Action> : current?.error ? <>
        <Label muted>{current.error}</Label>
        {!!attachment.text && <Label selectable>{attachment.text}</Label>}
      </> : <Label muted accessibilityLiveRegion="polite">Loading PDF page…</Label>}
    </ScrollView>
    {(pageCount !== undefined || page > 1) && <View style={[styles.pagination, { borderColor: colors.line, paddingBottom: bottom + 8 }]}>
      <IconButton icon="back" label="Previous PDF page" size={44} disabled={page <= 1 || !current} onPress={() => setPage((value) => value - 1)} />
      <Label kind="small" accessibilityLiveRegion="polite">Page {page}{pageCount ? ` of ${pageCount}` : ''}</Label>
      <IconButton icon="chevron" label="Next PDF page" size={44} disabled={!current || !pageCount || page >= pageCount} onPress={() => setPage((value) => value + 1)} />
    </View>}
  </>;
}

const styles = StyleSheet.create({
  preview: { padding: 18, gap: 10 },
  pageAction: { padding: 0 },
  page: { width: '100%', borderRadius: 8 },
  expand: { position: 'absolute', end: 8, bottom: 8, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
