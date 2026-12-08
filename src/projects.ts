import type { Thread } from './state';

export type Project = { id: string; name: string; instructions: string; updatedAt: number };
export type ChatWorkspace = { threads: Thread[]; projects: Project[] };

const draftPrefix = 'project:';
export const projectDraftKey = (id: string) => draftPrefix + id;
export const projectIdFromDraftKey = (id: string | null) => id?.startsWith(draftPrefix) ? id.slice(draftPrefix.length) : undefined;

export function chatInstructions(profile: string, project?: Project) {
  const shared = project?.instructions.trim();
  return [profile.trim(), shared ? `Project instructions\n${shared}` : ''].filter(Boolean).join('\n\n');
}
