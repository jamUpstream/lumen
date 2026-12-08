export const modelAlertsAvailable = false;
export const requestModelAlerts = async () => false;
export async function sendModelAlert(_modelName: string, _ready: boolean) {}
export const replyAlertsAvailable = false;
export const canOfferReplyAlerts = async () => false;
export const requestReplyAlerts = async () => false;
export type ReplyAlertKind = 'ready' | 'input' | 'failed';
export async function sendReplyAlert(_threadId: string, _kind: ReplyAlertKind) {}
export function onReplyAlertOpened(_open: (threadId: string) => void) {}
