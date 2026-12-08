import type { LocalModelId, OfflineModel } from './models';
import type { Turn } from './state';

export function modelInUse(_id: LocalModelId) {
  return false;
}

export async function streamLocalReply(_model: OfflineModel, _turn: Turn, _history: Turn[], _instructions: string,
  _signal: AbortSignal, _onUpdate: (answer: string) => void) {
  throw new Error('On-device replies are available in the Android app.');
}
