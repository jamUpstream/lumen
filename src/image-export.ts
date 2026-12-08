import { useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { ImageAttachment } from './media';
import { saveImage, shareImage } from './media-storage';
import { useToast } from './toast-state';

export function useImageExport() {
  const showToast = useToast();
  const inProgress = useRef(false);
  const [exporting, setExporting] = useState(false);

  async function exportImage({ id, extension }: ImageAttachment, action: 'save' | 'share') {
    if (inProgress.current) return;
    inProgress.current = true;
    setExporting(true);
    try {
      if (action === 'share') await shareImage(id, extension, `image/${extension}`);
      else if (await saveImage(id, extension, `image/${extension}`)) {
        showToast(Platform.OS === 'web' ? 'Image download started.' : 'Image saved.', 'success');
      }
    } catch {
      const message = action === 'share' ? 'Couldn’t share the image. You can save a copy instead.'
        : Platform.OS === 'web' ? 'Couldn’t download the image. Try again.'
        : 'Couldn’t save the image. Try a different folder.';
      showToast(message, 'error');
    } finally {
      inProgress.current = false;
      setExporting(false);
    }
  }

  return { exportImage, exporting };
}
