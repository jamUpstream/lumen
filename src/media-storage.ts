import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const folder = () => new Directory(Paths.document, 'lumen-media');
const mediaFile = (id: string, extension: string) => new File(folder(), `${id}.${extension}`);

export async function storeMedia(id: string, extension: string, bytes: Uint8Array) {
  folder().create({ idempotent: true, intermediates: true });
  const file = mediaFile(id, extension);
  try {
    await file.write(bytes);
  } catch (error) {
    if (file.exists) file.delete();
    throw error;
  }
}

export function readMedia(id: string, extension: string) {
  return mediaFile(id, extension).bytes();
}

export async function imageSource(id: string, extension: string) {
  const file = mediaFile(id, extension);
  if (!file.exists) throw new Error('This image file is no longer available.');
  return file.uri;
}

export async function deleteMedia(id: string, extension: string) {
  const file = mediaFile(id, extension);
  if (file.exists) file.delete();
}

export async function clearMedia() {
  const directory = folder();
  if (directory.exists) directory.delete();
}

export async function saveImage(id: string, extension: string, mimeType: string) {
  let destination: Directory;
  try {
    destination = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (['ERR_PICKER_CANCELLED', 'ERR_FILE_PICKING_CANCELLED'].includes((error as { code?: string })?.code ?? '')) return false;
    throw error;
  }
  const output = destination.createFile(`lumen-${id}.${extension}`, mimeType);
  try {
    await output.write(await readMedia(id, extension));
  } catch (error) {
    if (output.exists) output.delete();
    throw error;
  }
  return true;
}

export async function shareImage(id: string, extension: string, mimeType: string) {
  if (!await Sharing.isAvailableAsync()) throw new Error('Sharing is unavailable. Use Save image to export a copy.');
  await Sharing.shareAsync(await imageSource(id, extension), { mimeType, dialogTitle: 'Share image' });
}
