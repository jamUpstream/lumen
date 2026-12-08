import { launchImageLibraryAsync } from 'expo-image-picker';

export function profilePhotoUri(file: string) {
  return /^data:image\/(jpeg|png);base64,/.test(file) ? file : null;
}

export async function pickProfilePhoto() {
  const result = await launchImageLibraryAsync({ mediaTypes: ['images'] });
  if (result.canceled) return null;

  const image = new Image();
  image.src = result.assets[0].uri;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The profile photo could not be prepared.');
  const edge = Math.min(image.naturalWidth, image.naturalHeight);
  const left = (image.naturalWidth - edge) / 2;
  const top = (image.naturalHeight - edge) / 2;
  context.drawImage(image, left, top, edge, edge, 0, 0, 256, 256);
  return canvas.toDataURL('image/jpeg', 0.82);
}

export function removeProfilePhoto(_file: string) {}
