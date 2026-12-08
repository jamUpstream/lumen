import type { DownloadPauseState } from 'expo-file-system';
import type { LocalModelId } from './models';

export class ModelDownloadError extends Error {}

export type StoredModel = {
  id: LocalModelId;
  sha256: string;
  status: 'downloading' | 'verifying' | 'paused' | 'ready' | 'failed';
  bytes: number;
  resume?: DownloadPauseState;
  error?: string;
};

export type ModelTransfer = {
  start(): Promise<'paused' | 'downloaded'>;
  pause(): Promise<void>;
  checkpoint(): Pick<StoredModel, 'bytes' | 'resume'>;
  release(): void;
};
