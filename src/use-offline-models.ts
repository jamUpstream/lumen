import { useCallback, useEffect, useRef, useState } from 'react';
import { readInstalledModels, writeInstalledModel } from './local-data';
import { sendModelAlert } from './model-alerts';
import { createModelTransfer, downloadRestriction, removeModelFiles, restoreModel, verifyModel, watchDownloadNetwork } from './model-files';
import { offlineModels, type OfflineModel } from './models';
import type { ModelTransfer, StoredModel } from './offline-model-types';
import { modelInUse } from './local-inference';
import { useToast } from './toast-state';

type ModelEntries = Partial<Record<OfflineModel['id'], StoredModel>>;
type ModelOperation = { model: OfflineModel; transfer?: ModelTransfer; started?: boolean; pauseRequested?: boolean };

export function useOfflineModels(blocked: boolean, wifiOnly: boolean, alerts: boolean) {
  const [entries, setEntries] = useState<ModelEntries>({});
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const showToast = useToast();
  const [busyId, setBusyId] = useState<OfflineModel['id']>();
  const current = useRef<ModelEntries>({});
  const operation = useRef<ModelOperation | null>(null);
  const rules = useRef({ blocked, wifiOnly, alerts });
  rules.current = { blocked, wifiOnly, alerts };

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const saved = await readInstalledModels();
      const restored: ModelEntries = {};
      for (const model of offlineModels) {
        const item = saved.find(({ id }) => id === model.id);
        if (!item) continue;
        const recovered = await restoreModel(model, item);
        if (recovered) restored[model.id] = recovered;
        if (JSON.stringify(item) !== JSON.stringify(recovered)) await writeInstalledModel(model.id, recovered);
      }
      current.current = restored;
      setEntries(restored);
      setReady(true);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function publish(id: OfflineModel['id'], entry?: StoredModel) {
    current.current = { ...current.current, [id]: entry };
    setEntries(current.current);
  }

  async function save(entry: StoredModel) {
    await writeInstalledModel(entry.id, entry);
    publish(entry.id, entry);
  }

  const pause = useCallback(async () => {
    const job = operation.current;
    if (!job?.transfer || current.current[job.model.id]?.status !== 'downloading' || job.pauseRequested) return;
    job.pauseRequested = true;
    if (!job.started) return;
    try {
      await job.transfer.pause();
    } catch {
      if (operation.current === job && current.current[job.model.id]?.status === 'downloading') {
        showToast('Lumen couldn’t pause the download. Try again.', 'error');
      }
    } finally {
      job.pauseRequested = false;
    }
  }, [showToast]);

  useEffect(() => {
    async function checkNetwork() {
      const job = operation.current;
      if (!job?.transfer || current.current[job.model.id]?.status !== 'downloading') return;
      const restriction = blocked ? 'Downloads pause while offline mode is on.'
        : await downloadRestriction(wifiOnly).catch(() => 'Lumen couldn’t check the network. Reconnect and resume.');
      if (!restriction || operation.current !== job || rules.current.blocked !== blocked || rules.current.wifiOnly !== wifiOnly) return;
      showToast(restriction);
      await pause();
    }
    void checkNetwork();
    return watchDownloadNetwork(() => { void checkNetwork(); });
  }, [blocked, pause, showToast, wifiOnly]);

  async function download(model: OfflineModel) {
    if (!ready || operation.current || current.current[model.id]?.status === 'ready') return;
    const job: ModelOperation = { model };
    operation.current = job;
    setBusyId(model.id);
    const previous = current.current[model.id];
    const entry = { id: model.id, sha256: model.sha256 };
    let verifying = false;
    try {
      const restriction = rules.current.blocked ? 'Switch to Auto or Online only and turn off simulated offline to download.'
        : await downloadRestriction(rules.current.wifiOnly);
      if (restriction || rules.current.blocked) {
        showToast(restriction ?? 'Downloads pause while offline mode is on.', 'error');
        return;
      }
      job.transfer = createModelTransfer(model, previous, (bytes) => {
        if (operation.current === job && current.current[model.id]?.status === 'downloading') {
          publish(model.id, { ...entry, status: 'downloading', bytes: Math.min(bytes, model.bytes) });
        }
      });
      const checkpoint = job.transfer.checkpoint();
      await save({ ...entry, ...checkpoint, status: 'downloading' });
      const latestRestriction = await downloadRestriction(rules.current.wifiOnly);
      if (rules.current.blocked || latestRestriction || job.pauseRequested) {
        await save({ ...entry, ...checkpoint, status: 'paused' });
        if (rules.current.blocked || latestRestriction) showToast(latestRestriction ?? 'Downloads pause while offline mode is on.');
        return;
      }
      job.started = true;
      const result = await job.transfer.start();
      if (result === 'paused') {
        await save({ ...entry, ...job.transfer.checkpoint(), status: 'paused' });
        return;
      }
      verifying = true;
      await save({ ...entry, status: 'verifying', bytes: model.bytes });
      await verifyModel(model);
      await save({ ...entry, status: 'ready', bytes: model.bytes });
      showToast(`${model.tier} model downloaded.`, 'success');
      if (rules.current.alerts) void sendModelAlert(model.name, true).catch(() => {});
    } catch (error) {
      const details = !job.transfer || verifying;
      const message = details && error instanceof Error && !/expo|sqlite|exception/i.test(error.message)
        ? error.message : 'The download was interrupted. Check your connection and try again.';
      showToast(message, 'error');
      if (!job.transfer) return;
      await save({ ...entry, ...job.transfer.checkpoint(), status: 'failed', error: message }).catch(() => {
        publish(model.id, { ...entry, status: 'failed', bytes: 0, error: message });
      });
      if (rules.current.alerts) void sendModelAlert(model.name, false).catch(() => {});
    } finally {
      job.transfer?.release();
      operation.current = null;
      setBusyId(undefined);
    }
  }

  async function remove(model: OfflineModel) {
    if (operation.current) return;
    if (modelInUse(model.id)) {
      showToast('Stop the current reply before removing ' + model.tier + '.', 'error');
      return;
    }
    operation.current = { model };
    setBusyId(model.id);
    try {
      removeModelFiles(model);
      publish(model.id);
      await writeInstalledModel(model.id);
      showToast(`${model.tier} model removed.`, 'success');
    } catch {
      showToast('Lumen couldn’t remove all model files. Try again.', 'error');
    } finally {
      operation.current = null;
      setBusyId(undefined);
    }
  }

  return { entries, ready, loadFailed, busyId, load, download, pause, remove };
}
