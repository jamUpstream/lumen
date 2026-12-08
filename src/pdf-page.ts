import { NativeModules } from 'react-native';
import type { DocumentAttachment } from './media';

export type PdfPage = { uri: string; aspectRatio: number; pageCount: number };

export async function renderPdfPage(attachment: DocumentAttachment, page: number): Promise<PdfPage> {
  const renderer = NativeModules.LumenPdfPage;
  if (!renderer) throw new Error('PDF preview is unavailable on this device.');
  return renderer.render(attachment.id, attachment.pdf?.inline ?? null, page - 1);
}
