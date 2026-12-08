import { toByteArray } from 'base64-js';
import type { DocumentAttachment } from './media';
import { readMedia } from './media-storage';
import type { PdfPage } from './pdf-page';

export async function renderPdfPage(attachment: DocumentAttachment, pageNumber: number): Promise<PdfPage> {
  const { getDocument } = await import('unpdf/pdfjs');
  const bytes = attachment.pdf?.inline ? toByteArray(attachment.pdf.inline) : await readMedia(attachment.id, 'pdf');
  const task = getDocument({ data: bytes, useSystemFonts: true, useWasm: false, maxImageSize: 16_777_216 });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(pageNumber);
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1440 / Math.max(size.width, size.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    await page.render({ canvas, viewport }).promise;
    return { uri: canvas.toDataURL('image/jpeg', 0.9), aspectRatio: size.width / size.height, pageCount: pdf.numPages };
  } finally {
    await task.destroy();
  }
}
