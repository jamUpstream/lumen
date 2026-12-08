import assert from 'node:assert/strict';
import test from 'node:test';
import { pickExportDirectory } from '../src/export-directory.ts';

test('dismisses export picker cancellations even when Android obfuscates the error code', async () => {
  const cancellations = [
    { code: 'ERR_PICKER_CANCELLED' },
    { code: 'ERR_FILE_PICKING_CANCELLED' },
    Object.assign(new Error("Call to function 'FileSystem.pickDirectoryAsync' has been rejected.\n→ Caused by: The file picker was cancelled by the user"), { code: 'ERR_A' }),
    new Error('File picking was cancelled by the user'),
  ];
  for (const error of cancellations) {
    assert.equal(await pickExportDirectory(() => Promise.reject(error)), undefined);
  }
});

test('returns the selected folder and lets genuine picker failures reach the caller', async () => {
  const directory = { uri: 'content://selected-folder' };
  assert.equal(await pickExportDirectory(() => Promise.resolve(directory)), directory);
  const failure = Object.assign(new Error("Call to function 'FileSystem.pickDirectoryAsync' has been rejected.\n→ Caused by: Access denied"), { code: 'ERR_A' });
  await assert.rejects(pickExportDirectory(() => Promise.reject(failure)), (error) => error === failure);
});
