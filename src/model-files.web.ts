import type { OfflineModel } from './models';
import type { ModelTransfer, StoredModel } from './offline-model-types';

export const modelPreview = true;

export function restoreModel(_model: OfflineModel, stored: StoredModel): Promise<StoredModel> {
  return Promise.resolve(stored.status === 'downloading' || stored.status === 'verifying'
    ? { ...stored, status: 'paused' } : stored);
}

export function downloadRestriction(_wifiOnly: boolean): Promise<string | undefined> {
  return Promise.resolve(undefined);
}

export function watchDownloadNetwork(_check: () => void) {
  return () => {};
}

export function createModelTransfer(model: OfflineModel, old: StoredModel | undefined, onProgress: (bytes: number) => void): ModelTransfer {
  let bytes = old?.bytes ?? 0;
  let timer: ReturnType<typeof setInterval>;
  let stop: (() => void) | undefined;
  return {
    start: () => new Promise((resolve) => {
      stop = () => {
        clearInterval(timer);
        resolve('paused');
      };
      timer = setInterval(() => {
        bytes = Math.min(model.bytes, bytes + Math.ceil(model.bytes / 20));
        onProgress(bytes);
        if (bytes === model.bytes) {
          clearInterval(timer);
          resolve('downloaded');
        }
      }, 180);
    }),
    async pause() { stop?.(); },
    checkpoint: () => ({ bytes }),
    release: () => clearInterval(timer),
  };
}

export function verifyModel(_model: OfflineModel) {
  return Promise.resolve();
}

export function removeModelFiles(_model: OfflineModel) {}
