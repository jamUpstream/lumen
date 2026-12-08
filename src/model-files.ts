import { isRunningInExpoGo } from 'expo';
import { Directory, DownloadTask, File, Paths } from 'expo-file-system';
import * as Network from 'expo-network';
import { Platform } from 'react-native';
import type { OfflineModel } from './models';
import { ModelDownloadError, type ModelTransfer, type StoredModel } from './offline-model-types';

export const modelPreview = false;

function files(model: OfflineModel) {
  const directory = new Directory(Paths.document, 'offline-models');
  return {
    directory,
    partial: new File(directory, model.filename + '.part'),
    installed: new File(directory, model.filename),
  };
}

export function installedPath(model: OfflineModel) {
  const { installed } = files(model);
  return installed.exists && installed.size === model.bytes ? installed.uri : undefined;
}

function checkpoint(model: OfflineModel, resume?: StoredModel['resume']): Pick<StoredModel, 'bytes' | 'resume'> {
  const { partial } = files(model);
  const bytes = partial.size ?? 0;
  if (Platform.OS === 'android' && bytes > 0 && bytes < model.bytes) {
    return { bytes, resume: { url: model.url, fileUri: partial.uri, isDirectory: false, resumeData: String(bytes) } };
  }
  const usable = bytes < model.bytes && resume?.fileUri === partial.uri && resume.url === model.url;
  return { bytes, resume: usable ? resume : undefined };
}

export async function restoreModel(model: OfflineModel, stored: StoredModel): Promise<StoredModel | undefined> {
  if (stored.sha256 !== model.sha256) return undefined;
  if (installedPath(model)) return { id: model.id, sha256: model.sha256, status: 'ready', bytes: model.bytes };
  if (stored.status === 'ready') return undefined;
  const partial = checkpoint(model, stored.resume);
  if (partial.bytes === model.bytes && stored.status !== 'failed') {
    try {
      await verifyModel(model);
      return { id: model.id, sha256: model.sha256, status: 'ready', bytes: model.bytes };
    } catch (error) {
      return { ...stored, status: 'failed', bytes: 0, resume: undefined,
        error: error instanceof ModelDownloadError ? error.message : 'Couldn’t verify the model. Try downloading it again.' };
    }
  }
  if (stored.status === 'paused' || stored.status === 'downloading' || stored.status === 'verifying') {
    return { ...stored, ...partial, status: 'paused' };
  }
  return { ...stored, ...partial };
}

export async function downloadRestriction(wifiOnly: boolean) {
  if (isRunningInExpoGo()) return 'Use the Lumen app to download and run on-device models.';
  const network = await Network.getNetworkStateAsync();
  if (!network.isConnected || network.isInternetReachable === false) return 'Connect to the internet to download a model.';
  if (wifiOnly && network.type !== Network.NetworkStateType.WIFI && network.type !== Network.NetworkStateType.ETHERNET) {
    return 'Connect to Wi-Fi to download, or turn off Wi-Fi only.';
  }
}

export function watchDownloadNetwork(check: () => void) {
  const subscription = Network.addNetworkStateListener(check);
  return () => subscription.remove();
}

export function createModelTransfer(model: OfflineModel, old: StoredModel | undefined, onProgress: (bytes: number) => void): ModelTransfer {
  const { directory, partial } = files(model);
  directory.create({ idempotent: true, intermediates: true });
  const { bytes, resume } = checkpoint(model, old?.resume);
  const remaining = resume ? model.bytes - bytes : model.bytes;
  const required = remaining + model.minStorage * 1_000_000_000 - model.bytes;
  if (Paths.availableDiskSpace < required) {
    throw new ModelDownloadError('Free up ' + (required / 1_000_000_000).toFixed(2) + ' GB before downloading ' + model.tier + '.');
  }
  if (!resume && partial.exists) partial.delete();
  const options = { onProgress: (progress: { bytesWritten: number }) => onProgress(progress.bytesWritten) };
  const task = resume ? DownloadTask.fromSavable(resume, options) : File.createDownloadTask(model.url, partial, options);
  return {
    async start() {
      const file = await (resume ? task.resumeAsync() : task.downloadAsync());
      return file ? 'downloaded' : 'paused';
    },
    pause: () => task.state === 'active' ? task.pauseAsync() : Promise.resolve(),
    checkpoint: () => checkpoint(model, task.state === 'paused' ? task.savable() : undefined),
    release: () => task.release(),
  };
}

export async function verifyModel(model: OfflineModel) {
  const { partial, installed } = files(model);
  if (partial.size !== model.bytes || (await partial.digest('SHA-256')).toLowerCase() !== model.sha256) {
    if (partial.exists) partial.delete();
    throw new ModelDownloadError('The download did not pass verification. Download it again.');
  }
  if (installed.exists) installed.delete();
  partial.move(installed);
}

export function removeModelFiles(model: OfflineModel) {
  const { installed, partial } = files(model);
  if (partial.exists) partial.delete();
  if (installed.exists) installed.delete();
}
