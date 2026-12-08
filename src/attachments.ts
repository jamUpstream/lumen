import { fromByteArray, toByteArray } from 'base64-js';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { imageExtension, maxDocumentCharacters, maxImageBytes, newMediaId, type ChatAttachment, type ImageAttachment } from './media';
import { deleteMedia, readMedia, storeMedia } from './media-storage';

export type AttachmentPicker = 'Camera' | 'Photos' | 'Files';

async function pickedBytes(uri: string, file?: Blob) {
  if (file) return new Uint8Array(await file.arrayBuffer());
  if (Platform.OS !== 'web') return new File(uri).bytes();
  return new Uint8Array(await (await fetch(uri)).arrayBuffer());
}

function photo(bytes: Uint8Array, name: string): ImageAttachment {
  const extension = imageExtension(bytes);
  if (!extension) throw new Error('Choose a JPEG, PNG or WebP photo.');
  if (bytes.length > maxImageBytes) throw new Error('Choose a photo smaller than 3 MB.');
  return { kind: 'image', id: newMediaId(), name, extension, inline: `data:image/${extension};base64,${fromByteArray(bytes)}` };
}

async function pdfText(bytes: Uint8Array) {
  const { getDocument } = await import('unpdf/pdfjs');
  const task = getDocument({ data: bytes, disableFontFace: true, useWasm: false, useSystemFonts: false, useWorkerFetch: false });
  try {
    const document = await task.promise;
    let text = '';
    const maxPages = Math.min(document.numPages, 24);
    for (let index = 1; index <= maxPages; index++) {
      const page = await document.getPage(index);
      const { items } = await page.getTextContent();
      text += items.map((item) => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('') + '\n\n';
      page.cleanup();
      if (text.length > maxDocumentCharacters) return { text, excerpt: true };
    }
    return { text, excerpt: maxPages < document.numPages };
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('Unlock the PDF before attaching it.');
    throw new Error('This PDF could not be read. Try a fresh copy or attach the text separately.');
  } finally {
    await task.destroy();
  }
}

export async function pickChatAttachment(kind: AttachmentPicker): Promise<ChatAttachment | undefined> {
  if (kind !== 'Files') {
    if (kind === 'Camera' && Platform.OS !== 'web') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) throw new Error('Allow camera access in Settings to take a photo.');
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.72, exif: false };
    const result = await (kind === 'Camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > maxImageBytes) throw new Error('Choose a photo smaller than 3 MB.');
    return photo(await pickedBytes(asset.uri, asset.file), asset.fileName ?? 'Photo');
  }
  const result = await DocumentPicker.getDocumentAsync({ type: ['text/*', 'application/pdf', 'application/json', 'image/*'] });
  if (result.canceled) return;
  const file = result.assets[0];
  const isPdf = /\.pdf$/iu.test(file.name) || file.mimeType === 'application/pdf';
  const isImage = /\.(?:jpg|jpeg|png|webp)$/iu.test(file.name) || !!file.mimeType?.startsWith('image/');
  if (!isPdf && !isImage && !/\.(?:txt|md|markdown|csv|tsv|json|log|html?)$/iu.test(file.name) && !file.mimeType?.startsWith('text/')) {
    throw new Error('Choose a photo, PDF, Markdown or plain text file.');
  }
  const limit = isImage ? maxImageBytes : (isPdf ? 12 : 1) * 1024 * 1024;
  if ((file.size ?? 0) > limit) throw new Error(`Choose a file smaller than ${limit / 1024 / 1024} MB.`);
  const bytes = await pickedBytes(file.uri, file.file);
  if (bytes.length > limit) throw new Error(`Choose a file smaller than ${limit / 1024 / 1024} MB.`);
  if (isImage) return photo(bytes, file.name);
  const parsed = isPdf ? await pdfText(bytes.slice()) : { text: new TextDecoder('utf-8').decode(bytes), excerpt: false };
  const text = parsed.text.trim();
  if (!text && !isPdf) throw new Error('This file has no text.');
  return { kind: 'document', id: newMediaId(), name: file.name, text: text.slice(0, maxDocumentCharacters),
    excerpt: parsed.excerpt || text.length > maxDocumentCharacters,
    pdf: isPdf ? { inline: fromByteArray(bytes) } : undefined };
}

export async function commitAttachment(attachment: ChatAttachment): Promise<ChatAttachment> {
  if (attachment.kind === 'image' && attachment.inline) {
    await storeMedia(attachment.id, attachment.extension, toByteArray(attachment.inline.split(',', 2)[1]));
    return { ...attachment, inline: undefined };
  }
  if (attachment.kind === 'document' && attachment.pdf?.inline) {
    await storeMedia(attachment.id, 'pdf', toByteArray(attachment.pdf.inline));
    return { ...attachment, pdf: {} };
  }
  return attachment;
}

export async function deleteAttachment(attachment?: ChatAttachment) {
  if (attachment?.kind === 'image' && !attachment.inline) {
    await deleteMedia(attachment.id, attachment.extension);
  } else if (attachment?.kind === 'document' && attachment.pdf && !attachment.pdf.inline) {
    await deleteMedia(attachment.id, 'pdf');
  }
}

export async function copyAttachmentForChat(attachment: ChatAttachment): Promise<ChatAttachment> {
  const extension = attachment.kind === 'image' ? attachment.extension : attachment.pdf ? 'pdf' : undefined;
  if (!extension) return attachment;
  const id = newMediaId();
  await storeMedia(id, extension, await readMedia(attachment.id, extension));
  return { ...attachment, id };
}

export async function photoData(attachment: ImageAttachment) {
  if (attachment.inline) return attachment.inline;
  return `data:image/${attachment.extension};base64,${fromByteArray(await readMedia(attachment.id, attachment.extension))}`;
}
