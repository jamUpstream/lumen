import { File, Paths } from 'expo-file-system';

function isProfilePhoto(file: string) {
  return /^lumen-profile-\d+\.[a-z0-9]+$/i.test(file);
}

export function profilePhotoUri(file: string) {
  return isProfilePhoto(file) ? new File(Paths.document, file).uri : null;
}

export async function pickProfilePhoto() {
  const { launchImageLibraryAsync } = await import('expo-image-picker');
  const result = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.75 });
  if (result.canceled) return null;

  const source = new File(result.assets[0].uri);
  const extension = /^\.[a-z0-9]+$/i.test(source.extension) ? source.extension : '.jpg';
  const name = 'lumen-profile-' + Date.now() + extension;
  source.copy(new File(Paths.document, name));
  return name;
}

export function removeProfilePhoto(file: string) {
  if (!isProfilePhoto(file)) return;
  const image = new File(Paths.document, file);
  if (image.exists) image.delete();
}
