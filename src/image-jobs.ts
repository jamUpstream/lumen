import { useSyncExternalStore } from 'react';
import { generateWorkersImage, type ImageConnection, type ImageJob } from './cloudflare-images';
import { deleteMedia, storeMedia } from './media-storage';
import type { ImageAttachment } from './media';

type UpdateImageJobs = (change: (jobs: ImageJob[]) => ImageJob[]) => Promise<boolean>;
const inProgress = new Set<string>();
const listeners = new Set<() => void>();
let revision = 0;

function notify() {
  revision++;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useImageJobStatus() {
  useSyncExternalStore(subscribe, () => revision, () => 0);
}

export function imageJobRunning(id: string) {
  return inProgress.has(id);
}

export function generatedImage(job: ImageJob): ImageAttachment | undefined {
  if (job.output) return { kind: 'image', id: job.id, extension: job.output.extension, name: 'Generated image' };
}

export async function completeImageJob(connection: ImageConnection, job: ImageJob, signal: AbortSignal, updateJobs: UpdateImageJobs,
  recordActivity: Parameters<typeof generateWorkersImage>[3]) {
  if (inProgress.has(job.id)) throw new Error('This image is already being generated.');
  inProgress.add(job.id);
  notify();
  try {
    let queued = false;
    await updateJobs((jobs) => { queued = jobs.some(({ id }) => id === job.id && !job.output); return jobs; });
    if (!queued) throw new Error('This prompt is no longer in the image queue.');
    if (signal.aborted) return false;
    const { bytes, output } = await generateWorkersImage(connection, job, signal, recordActivity);
    if (signal.aborted) return false;
    await storeMedia(job.id, output.extension, bytes);
    let committed = false;
    try {
      if (signal.aborted) return false;
      let found = false;
      const saved = await updateJobs((jobs) => jobs.map((entry) => {
        if (entry.id !== job.id) return entry;
        found = true;
        return { ...entry, output };
      }));
      committed = saved && found;
      if (!committed) throw new Error('Could not save the generated image.');
      return true;
    } finally {
      if (!committed) await deleteMedia(job.id, output.extension).catch(() => {});
    }
  } finally {
    inProgress.delete(job.id);
    notify();
  }
}
