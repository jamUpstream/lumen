import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Keyboard, Platform, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { InstructionsEditor } from '../src/instructions-editor';
import { Overlay, useSheetBottomInset } from '../src/overlay';
import { pickProfilePhoto, profilePhotoUri, removeProfilePhoto } from '../src/profile-photo';
import { RemovalConfirmation } from '../src/removal-confirmation';
import { fallbackName, useLumen } from '../src/state';
import { interfaceType } from '../src/theme';
import { useToast } from '../src/toast-state';
import { Action, AppBarTitle, Frame, Header, Icon, IconButton, Label, Logo, PageScroll, Row, SheetHeader, useCollapsingTitle } from '../src/ui';

export default function Profile() {
  const router = useRouter();
  const { editor } = useLocalSearchParams<{ editor?: string }>();
  const { colors, preferences, update, select } = useLumen();
  const { measureTitle, collapseStyle, onScroll } = useCollapsingTitle();
  const font = interfaceType(preferences.interfaceFont);
  const { width, fontScale } = useWindowDimensions();
  const bottom = useSheetBottomInset();
  const showToast = useToast();
  const stackFields = width / fontScale < 290;
  const [fullName, setFullName] = useState(preferences.fullName);
  const [nickname, setNickname] = useState(preferences.name);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [photoMenu, setPhotoMenu] = useState<'options' | 'remove'>();
  const [instructionsOpen, setInstructionsOpen] = useState(editor === 'instructions');
  const savedProfile = {
    fullName: fullName.trim(),
    name: nickname.trim(),
  };
  const changed = savedProfile.fullName !== preferences.fullName
    || savedProfile.name !== preferences.name;
  const photo = profilePhotoUri(preferences.avatarFile);

  function back() {
    Keyboard.dismiss();
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/[screen]', params: { screen: 'settings' } });
  }

  async function save() {
    if (saving || (!changed && !failed)) return;
    setSaving(true);
    Keyboard.dismiss();
    const persisted = await update(savedProfile, 'The profile could not be saved. Try again.');
    setSaving(false);
    setFailed(!persisted);
    if (persisted) {
      showToast('Profile saved.', 'success');
      select();
    }
  }

  async function savePhoto(file: string) {
    const previous = preferences.avatarFile;
    const error = file ? 'The photo could not be saved. Try again.' : 'The photo could not be removed. Try again.';
    if (!await update({ avatarFile: file }, error)) {
      await update({ avatarFile: previous }, error);
      if (file !== previous) removeProfilePhoto(file);
      return false;
    }
    if (previous !== file) removeProfilePhoto(previous);
    return true;
  }

  async function editPhoto() {
    if (pickingPhoto) return;
    setPickingPhoto(true);
    try {
      const file = await pickProfilePhoto();
      if (file && await savePhoto(file)) {
        showToast('Profile photo saved.', 'success');
      }
    } catch {
      showToast('Unable to open or save that photo.', 'error');
    } finally {
      setPickingPhoto(false);
    }
  }

  async function confirmRemovePhoto(close: (after?: () => void) => void) {
    if (pickingPhoto || !photo) return;
    setPickingPhoto(true);
    try {
      if (await savePhoto('')) close(() => showToast('Profile photo removed.', 'success'));
    } catch {
      showToast('Could not delete the saved photo file.', 'error');
    } finally {
      setPickingPhoto(false);
    }
  }

  return (
    <Frame header={(
      <Header>
        <IconButton icon="back" label="Back" onPress={back} />
        <AppBarTitle collapseStyle={collapseStyle}>Profile</AppBarTitle>
        <IconButton icon="check" label="Save profile" accent={(changed || failed) && !saving}
          disabled={saving || (!changed && !failed)} onPress={() => { void save(); }} />
      </Header>
    )}>
      <PageScroll keyboardAware onScroll={onScroll}>
        <Label kind="title" accessibilityRole="header" onLayout={measureTitle}>Profile</Label>
        <Action label="Profile photo options" disabled={pickingPhoto} containerStyle={styles.photoTarget}
          onPress={() => { Keyboard.dismiss(); setPhotoMenu('options'); }}
          style={[styles.avatar, { backgroundColor: colors.soft }]}>
          {photo ? <Image source={{ uri: photo }} style={styles.photo} accessible={false} /> : <Logo size={46} />}
        </Action>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <View style={[styles.nameField, stackFields && styles.stackedField,
            { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line }]}>
            <Label muted style={stackFields ? undefined : styles.nameLabel}>Full name</Label>
            <TextInput accessibilityLabel="Full name" placeholder="Your name" placeholderTextColor={colors.muted}
              keyboardAppearance={colors.dark ? 'dark' : 'light'}
              autoCapitalize="words" autoComplete="name" maxLength={80} value={fullName} onChangeText={setFullName}
              style={[styles.nameInput, !stackFields && styles.fill, font, { color: colors.ink }]} />
          </View>
          <View style={[styles.nameField, stackFields && styles.stackedField]}>
            <Label muted style={stackFields ? undefined : styles.nameLabel}>Nickname</Label>
            <TextInput accessibilityLabel="Nickname" placeholder={fallbackName} placeholderTextColor={colors.muted}
              keyboardAppearance={colors.dark ? 'dark' : 'light'}
              autoCapitalize="words" maxLength={40} value={nickname} onChangeText={setNickname}
              style={[styles.nameInput, !stackFields && styles.fill, font, { color: colors.ink }]} />
          </View>
        </View>
        <Label muted kind="small">Lumen uses your nickname in greetings when you set one.</Label>
        <View style={styles.instructions}>
          <Label kind="strong" accessibilityRole="header">Instructions</Label>
          <Action label="How you’d like Lumen to respond" onPress={() => { Keyboard.dismiss(); setInstructionsOpen(true); }}
            style={[styles.instructionsRow, { backgroundColor: colors.card }]}>
            <Label muted={!preferences.responseInstructions} numberOfLines={2} style={styles.fill}>
              {preferences.responseInstructions || 'How you’d like Lumen to respond'}
            </Label>
            <Icon name="chevron" size={17} color={colors.muted} />
          </Action>
          <Label muted kind="small">Your response preferences are saved on this phone.</Label>
        </View>
        {saving && <Label muted kind="small" accessibilityLiveRegion="polite">Saving…</Label>}
      </PageScroll>
      {instructionsOpen && <InstructionsEditor onClose={() => setInstructionsOpen(false)} />}
      {photoMenu === 'options' && <Overlay kind="sheet" scrollableSheet compactSheet onClose={() => setPhotoMenu(undefined)}
        sheetHeader={(close) => <SheetHeader title="Profile photo" closeLabel="Close photo options" onClose={() => close()} />}>
        {(close) => (
          <View style={[styles.photoOptions, { paddingBottom: bottom + 14 }]}>
            <Row icon={photo ? 'new' : 'image'} label={photo ? 'Edit photo' : 'Upload photo'} rounded chevron={false} onPress={() => {
              if (Platform.OS === 'web') {
                close();
                void editPhoto();
              } else close(() => { void editPhoto(); });
            }} />
            {photo && <Row icon="trash" label="Remove photo" rounded chevron={false} destructive
              onPress={() => close(() => setPhotoMenu('remove'))} />}
          </View>
        )}
      </Overlay>}
      {photoMenu === 'remove' && <Overlay kind="dialog" preventDismiss={pickingPhoto} onClose={() => setPhotoMenu(undefined)}>
        {(close) => <RemovalConfirmation title="Remove profile photo?" description="Your profile will show the Lumen icon."
          confirmLabel="Confirm remove photo" confirmText="Remove photo" busy={pickingPhoto}
          onCancel={() => close()} onConfirm={() => { void confirmRemovePhoto(close); }} />}
      </Overlay>}
    </Frame>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  photoTarget: { alignSelf: 'center', marginVertical: 10 },
  avatar: { width: 94, height: 94, borderRadius: 47, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
  photoOptions: { paddingHorizontal: 14, gap: 4 },
  card: { borderRadius: 9, overflow: 'hidden' },
  nameField: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 56 },
  stackedField: { flexDirection: 'column', alignItems: 'stretch', gap: 0, paddingTop: 8 },
  nameLabel: { width: 96 },
  nameInput: { minHeight: 44, minWidth: 0, paddingVertical: 6, fontSize: 16 },
  instructions: { gap: 9, paddingTop: 9 },
  instructionsRow: { flexDirection: 'row', minHeight: 54, gap: 10, paddingHorizontal: 14, borderRadius: 9 },
});
