import { fetch } from 'expo/fetch';
import { maxSkillBytes, parseSkill } from './skills';

export type SkillCandidate = { path: string; url: string; source: string };

function githubLocation(link: string) {
  const invalid = new Error('Enter a public GitHub repository, folder, or SKILL.md link.');
  let url: URL;
  try { url = new URL(link); } catch { throw invalid; }
  if (url.origin !== 'https://github.com' || url.username || url.password) throw invalid;
  const [owner, repo, view, ref, ...parts] = url.pathname.replace(/^\/|\/$/g, '').split('/').map(decodeURIComponent);
  if (!owner || !/^[\w-]+$/.test(owner) || !repo || !/^[\w.-]+$/.test(repo) || repo === '.' || repo === '..' ||
    (view && (!ref || !['tree', 'blob'].includes(view))) || parts.some((part) => !part || /[\\/]/.test(part) || part === '.' || part === '..')) throw invalid;
  const path = parts.join('/');
  if (view === 'blob' && parts.at(-1) !== 'SKILL.md') throw invalid;
  return { repo: `${owner}/${repo.replace(/\.git$/, '')}`, ref: ref ?? 'HEAD', path, file: view === 'blob' };
}

async function readGitHub(url: string, signal: AbortSignal, limit: number, accept: string) {
  const response = await fetch(url, { signal, redirect: 'error', headers: { Accept: accept } })
    .catch(() => { throw new Error('Could not reach GitHub. Check your connection and try again.'); });
  if (!response.ok || !response.body) {
    void response.body?.cancel().catch(() => {});
    if (response.status === 403 || response.status === 429) throw new Error('GitHub limited public requests. Try again later.');
    if (response.status === 404) throw new Error('GitHub could not find that public repository, branch or file.');
    throw new Error('GitHub could not load this skill. Try again.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let result = '';
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return result + decoder.decode();
      bytes += value.byteLength;
      if (bytes > limit) throw new Error(limit === maxSkillBytes ? 'This SKILL.md exceeds 64 KB.' : 'This repository is too large. Paste the direct SKILL.md link.');
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export async function findGitHubSkills(link: string, signal: AbortSignal): Promise<SkillCandidate[]> {
  const { repo, ref, path, file } = githubLocation(link);
  const api = `https://api.github.com/repos/${repo}`;
  const branch = encodeURIComponent(ref);
  const source = (filePath: string) => `https://github.com/${repo}/blob/${branch}/${filePath.split('/').map(encodeURIComponent).join('/')}`;
  if (file) return [{ path, source: source(path), url: `${api}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${branch}` }];
  const raw = await readGitHub(`${api}/git/trees/${branch}?recursive=1`, signal, 8 * 1024 * 1024, 'application/vnd.github+json');
  const result: { truncated?: boolean; tree?: { path: string; mode: string; type: string; sha: string; size?: number }[] } = JSON.parse(raw);
  if (result.truncated) throw new Error('This repository is too large. Paste the direct SKILL.md link.');
  const candidates = (result.tree ?? []).filter((entry) => entry.type === 'blob' && /^100(?:644|755)$/.test(entry.mode) &&
    /^[a-f\d]{40}$/i.test(entry.sha) && (!path || entry.path.startsWith(path + '/')) &&
    entry.path.split('/').at(-1) === 'SKILL.md' && (entry.size ?? 0) <= maxSkillBytes);
  if (!candidates.length) throw new Error('No importable SKILL.md files were found at that link.');
  if (candidates.length > 100) throw new Error('This repository has many skills. Paste a link to a skill folder or SKILL.md file.');
  return candidates.map(({ path: filePath, sha }) => ({ path: filePath, source: source(filePath), url: `${api}/git/blobs/${sha}` }));
}

export async function readGitHubSkill(candidate: SkillCandidate, signal: AbortSignal) {
  const text = await readGitHub(candidate.url, signal, maxSkillBytes, 'application/vnd.github.raw+json');
  return parseSkill(text, candidate.source);
}
