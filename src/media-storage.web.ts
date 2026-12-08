import { clear, createStore, del, get, set } from 'idb-keyval';

const media = createStore('lumen-media', 'images');

export function storeMedia(id: string, _extension: string, bytes: Uint8Array) {
  return set(id, bytes, media);
}

export async function readMedia(id: string, _extension: string) {
  const bytes = await get<Uint8Array>(id, media);
  if (!bytes) throw new Error('This image file is no longer available.');
  return bytes;
}

export async function imageSource(id: string, extension: string) {
  const blob = new Blob([await readMedia(id, extension) as Uint8Array<ArrayBuffer>], { type: `image/${extension}` });
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function deleteMedia(id: string, _extension: string) {
  return del(id, media);
}

export function clearMedia() {
  return clear(media);
}

export async function saveImage(id: string, extension: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([await readMedia(id, extension) as Uint8Array<ArrayBuffer>], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `lumen-${id}.${extension}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return true;
}

export async function shareImage(id: string, extension: string, mimeType: string) {
  if (!navigator.share || !navigator.canShare) throw new Error('Sharing is unavailable. Use Save image to download a copy.');
  const file = new File([await readMedia(id, extension) as Uint8Array<ArrayBuffer>], `lumen-${id}.${extension}`, { type: mimeType });
  if (!navigator.canShare({ files: [file] })) throw new Error('Use Save image to download a copy.');
  await navigator.share({ files: [file] }).catch((error: DOMException) => {
    if (error.name !== 'AbortError') throw error;
  });
}
