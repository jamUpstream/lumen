export type ArtifactFile = { name: string; mimeType: string; source: string };
export type ArtifactSaveResult = { message: string; open?: () => Promise<string | undefined> };

export function artifactFile(kind: 'HTML' | 'Markdown', title: string, source: string): ArtifactFile {
  const html = kind === 'HTML';
  const stem = Array.from(title.normalize('NFKC').trim().replace(/\.(?:html?|md|markdown)$/iu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')).slice(0, 50).join('').replace(/-$/u, '');
  const name = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/iu.test(stem) ? `lumen-${stem}` : stem || 'lumen-export';
  return { name: `${name}.${html ? 'html' : 'md'}`, mimeType: html ? 'text/html' : 'text/markdown', source };
}
