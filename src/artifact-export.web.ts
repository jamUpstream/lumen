import type { ArtifactFile, ArtifactSaveResult } from './artifact-file';

const unavailable = 'File sharing is unavailable in this browser. Use Save file to download a copy.';

export async function saveArtifact({ name, source, mimeType }: ArtifactFile): Promise<ArtifactSaveResult> {
  const url = URL.createObjectURL(new Blob([source], { type: `${mimeType};charset=utf-8` }));
  const download = document.createElement('a');
  download.download = name;
  download.href = url;
  document.body.append(download);
  try {
    download.click();
  } finally {
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return { message: `Download started for ${name}.` };
}

export async function shareArtifact({ name, source, mimeType }: ArtifactFile) {
  if (!navigator.share || !navigator.canShare) return unavailable;
  const data = { files: [new File([source], name, { type: mimeType })] };
  if (!navigator.canShare(data)) return unavailable;
  try {
    await navigator.share(data);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    if (error instanceof DOMException && error.name === 'NotAllowedError') return unavailable;
    throw error;
  }
}
