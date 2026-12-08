import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { getNetworkStateAsync } from 'expo-network';
import { maxSkillBytes, parseSkill } from './skills';

export const skillOfflineMessage = 'Connect to the internet and turn off Offline only to install skills.';

export async function requireSkillConnection(offline: boolean) {
  if (offline) throw new Error(skillOfflineMessage);
  const network = await getNetworkStateAsync();
  if (network.isConnected !== true || network.isInternetReachable === false) throw new Error(skillOfflineMessage);
}

export async function pickSkillMarkdown(offline: boolean) {
  if (offline) throw new Error(skillOfflineMessage);
  const result = await getDocumentAsync({ copyToCacheDirectory: true, base64: false });
  if (result.canceled) return;
  const asset = result.assets[0];
  try {
    if (!asset || !/\.(?:md|markdown)$/i.test(asset.name)) throw new Error('Choose a Markdown file ending in .md or .markdown.');
    await requireSkillConnection(offline);
    const file = asset.file ?? new File(asset.uri);
    const tooLarge = new Error('Choose a Markdown file no larger than 64 KB.');
    if ((asset.size ?? file.size) > maxSkillBytes) throw tooLarge;
    const content = await file.text();
    if (new TextEncoder().encode(content).byteLength > maxSkillBytes) throw tooLarge;
    return parseSkill(content, asset.name, asset.name);
  } finally {
    if (asset?.file && asset.uri.startsWith('blob:')) URL.revokeObjectURL(asset.uri);
  }
}
