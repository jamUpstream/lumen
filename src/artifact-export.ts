import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { ArtifactFile, ArtifactSaveResult } from './artifact-file';

let shareSequence = 0;

export async function saveArtifact({ name, source, mimeType }: ArtifactFile): Promise<ArtifactSaveResult | undefined> {
  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === 'ERR_PICKER_CANCELLED' || code === 'ERR_FILE_PICKING_CANCELLED') return;
    throw error;
  }
  // Keep .md intact with Android document providers that do not map text/markdown to an extension.
  const output = directory.createFile(name, Platform.OS === 'android' && mimeType === 'text/markdown' ? 'application/octet-stream' : mimeType);
  try {
    await output.write(source);
  } catch (error) {
    try { output.delete(); } catch { /* The document provider may revoke write access. */ }
    throw error;
  }
  const basename = Paths.basename(output.uri).split('/').at(-1)?.split(':').at(-1);
  const visibleName = basename?.endsWith(mimeType === 'text/html' ? '.html' : '.md') ? basename : name;
  return {
    message: `Saved ${visibleName}`,
    open: async () => {
      try {
        await output.preview({ mimeType });
      } catch {
        return output.text();
      }
      return undefined;
    },
  };
}

export async function shareArtifact({ name, source, mimeType }: ArtifactFile) {
  if (!(await Sharing.isAvailableAsync())) return 'Sharing is unavailable. Use Save file to export a copy.';
  const directory = new Directory(Paths.cache, 'artifact-exports', `${Date.now()}-${++shareSequence}`);
  directory.create({ intermediates: true });
  const output = new File(directory, name);
  try {
    await output.write(source);
    // The receiving app can read the attachment after the share sheet closes.
    await Sharing.shareAsync(output.uri, {
      mimeType, UTI: mimeType === 'text/html' ? 'public.html' : 'net.daringfireball.markdown', dialogTitle: 'Share file',
    });
  } catch (error) {
    try { directory.delete(); } catch { /* Temporary exports live in the system cache. */ }
    throw error;
  }
  return undefined;
}
