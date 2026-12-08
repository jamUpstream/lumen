import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { ChatAttachment, ImageAttachment } from './media';
import { imageSource } from './media-storage';
import { useLumen } from './state';
import { Action, Icon, IconButton, Label } from './ui';

export function useMediaImageSource(image: ImageAttachment) {
  const [uri, setUri] = useState(image.inline);
  useEffect(() => {
    let active = true;
    setUri(image.inline);
    if (!image.inline) void imageSource(image.id, image.extension).then((source) => {
      if (active) setUri(source);
    }).catch(() => {});
    return () => { active = false; };
  }, [image.id, image.extension, image.inline]);
  return uri;
}

export function MediaImage({ image, large = false, composer = false }: { image: ImageAttachment; large?: boolean; composer?: boolean }) {
  const { colors } = useLumen();
  const uri = useMediaImageSource(image);
  const style = large ? styles.largeImage : composer ? styles.composerImage : styles.thumbnail;
  return uri ? <Image accessibilityLabel={image.name} source={{ uri }} style={[style, { backgroundColor: colors.bar }]}
    resizeMode={large ? 'contain' : 'cover'} />
    : <View style={[style, styles.placeholder, { backgroundColor: colors.button }]}><Icon name="image" color={colors.muted} /></View>;
}

export function AttachmentCard({ attachment, onOpen }: { attachment: ChatAttachment; onOpen: () => void }) {
  const { colors } = useLumen();
  return <View style={[styles.attachment, { backgroundColor: colors.card, borderColor: colors.line }]}>
    <Action label={`View attachment ${attachment.name}`} containerStyle={styles.wrap} highlightColor={colors.button} onPress={onOpen} style={styles.row}>
      {attachment.kind === 'image' ? <MediaImage image={attachment} /> : <Icon name="file" size={20} color={colors.accentText} />}
      <View style={styles.wrap}>
        <Label numberOfLines={1} kind="strong">{attachment.name}</Label>
        <Label kind="small" muted>{attachment.kind === 'image' ? 'Photo' : attachment.pdf ? 'PDF' : attachment.excerpt ? 'Text excerpt' : 'Document text'}</Label>
      </View>
    </Action>
  </View>;
}

export function ComposerAttachment({ attachment, onRemove, onOpen }: { attachment: ChatAttachment; onRemove: () => void; onOpen: () => void }) {
  const { colors } = useLumen();
  return <View style={styles.composerTile}>
    <Action label={`View attachment ${attachment.name}`} onPress={onOpen}
      style={attachment.kind === 'image' ? styles.imageAction : [styles.fileTile, { backgroundColor: colors.panel, borderColor: colors.line }]}>
      {attachment.kind === 'image' ? <MediaImage image={attachment} composer /> : <>
        <Icon name="file" color={colors.accentText} size={19} />
        <View style={styles.wrap}>
          <Label kind="strong" numberOfLines={2}>{attachment.name}</Label>
          <Label kind="small" muted>{attachment.pdf ? 'PDF' : 'Document'}</Label>
        </View>
      </>}
    </Action>
    <View style={styles.remove}>
      <IconButton icon="close" label="Remove attachment" size={32} glyphSize={17} onPress={onRemove} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minWidth: 0 },
  attachment: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, paddingHorizontal: 4 },
  row: { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'center', gap: 9, padding: 7, minHeight: 52 },
  thumbnail: { width: 40, height: 40, borderRadius: 8 },
  largeImage: { width: '100%', aspectRatio: 1, borderRadius: 12 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  composerTile: { alignSelf: 'flex-start', maxWidth: '100%', marginTop: 4, marginStart: 4, marginEnd: 4 },
  imageAction: { padding: 0, borderRadius: 13 },
  composerImage: { width: 88, height: 88, borderRadius: 13 },
  fileTile: { flexDirection: 'row', justifyContent: 'flex-start', width: 218, maxWidth: '100%', minHeight: 66, gap: 9,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 13, paddingStart: 10, paddingEnd: 40, paddingVertical: 8 },
  remove: { position: 'absolute', top: 0, end: 0 },
});
