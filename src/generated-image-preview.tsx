import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ImageLightbox, LightboxImageButton } from './image-lightbox';
import type { ImageAttachment } from './media';
import { Overlay, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import { useLumen } from './state';
import { Header, IconButton, Label, Row } from './ui';

export function GeneratedImagePreview({ image, exporting, onSave, onClose }: {
  image: ImageAttachment; exporting: boolean; onSave: () => void; onClose: () => void;
}) {
  const { colors } = useLumen();
  const bottom = useSheetBottomInset();
  const [menuOpen, setMenuOpen] = useState(false);
  const [lightbox, setLightbox] = useState(false);

  function openLightbox() {
    setMenuOpen(false);
    setLightbox(true);
  }

  return <Overlay kind="full-sheet" scrollableSheet onClose={onClose} preventDismiss={exporting || lightbox} backKeepsSheetOpen={menuOpen} onBack={() => {
    if (!menuOpen) return false;
    setMenuOpen(false);
    return true;
  }} sheetHeader={(close) => <Header>
    <IconButton icon="close" label="Close image preview" size={44} solid={false} highlight disabled={exporting} onPress={() => close()} />
    <Label kind="strong" accessibilityRole="header" style={styles.title}>{image.name}</Label>
    <IconButton icon="more" label={menuOpen ? 'Close image options' : 'Image options'} selected={menuOpen}
      size={44} solid={false} highlight disabled={exporting} onPress={() => setMenuOpen(!menuOpen)} />
  </Header>}>
    {() => <View style={styles.body}>
      <ScrollView {...sheetScrollIndicators} contentContainerStyle={[styles.preview, { paddingBottom: bottom + 16 }]}>
        <LightboxImageButton image={image} onOpen={openLightbox} />
      </ScrollView>
      {menuOpen && <>
        <Pressable accessible={false} focusable={false} style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
        <View style={[styles.menu, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Row icon="download" label="Save image" rounded chevron={false} divider onPress={() => { setMenuOpen(false); onSave(); }} />
          <Row icon="expand" label="Open lightbox" rounded chevron={false} onPress={openLightbox} />
        </View>
      </>}
      {lightbox && <ImageLightbox image={image} onClose={() => setLightbox(false)} />}
    </View>}
  </Overlay>;
}

const styles = StyleSheet.create({
  title: { flex: 1, textAlign: 'center' },
  body: { flex: 1, minHeight: 0 },
  preview: { padding: 16 },
  menu: { position: 'absolute', top: 4, right: 14, width: 200, maxWidth: '90%', borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden', padding: 5 },
});
