import { isRunningInExpoGo } from 'expo';
import { AppState, Platform } from 'react-native';

const Notifications = isRunningInExpoGo() ? undefined : require('expo-notifications') as typeof import('expo-notifications');
export const modelAlertsAvailable = !!Notifications;
const channelId = 'model-downloads';
const replyChannelId = 'replies';

export const replyAlertsAvailable = !!Notifications && Platform.OS === 'android';
export type ReplyAlertKind = 'ready' | 'input' | 'failed';

Notifications?.setNotificationHandler({
  handleNotification: async ({ request }) => {
    const show = request.content.data?.kind !== 'reply' || AppState.currentState !== 'active';
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: false, shouldSetBadge: false };
  },
});

export async function requestModelAlerts() {
  if (!Notifications) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: 'Model downloads', importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  return current.granted || (current.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
}

export async function canOfferReplyAlerts() {
  if (!replyAlertsAvailable || !Notifications) return false;
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  return granted || canAskAgain;
}

export async function requestReplyAlerts() {
  if (!replyAlertsAvailable || !Notifications) return false;
  const channel = await Notifications.setNotificationChannelAsync(replyChannelId, {
    name: 'Replies', importance: Notifications.AndroidImportance.DEFAULT,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });
  if (channel?.importance === Notifications.AndroidImportance.NONE) return false;
  const current = await Notifications.getPermissionsAsync();
  return current.granted || (current.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
}

export async function sendReplyAlert(threadId: string, kind: ReplyAlertKind) {
  if (!replyAlertsAvailable || !Notifications || !(await Notifications.getPermissionsAsync()).granted) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: kind === 'ready' ? 'Your reply is ready' : kind === 'input' ? 'Lumen needs your input' : 'A reply needs your attention',
      body: 'Open Lumen to view the conversation.',
      data: { kind: 'reply', threadId },
    },
    trigger: { channelId: replyChannelId },
  });
}

export function onReplyAlertOpened(open: (threadId: string) => void) {
  if (!replyAlertsAvailable || !Notifications) return;
  const notifications = Notifications;
  function handle(response: import('expo-notifications').NotificationResponse | null) {
    if (response?.actionIdentifier !== notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const data = response.notification.request.content.data;
    if (data?.kind !== 'reply' || typeof data.threadId !== 'string') return;
    notifications.clearLastNotificationResponse();
    open(data.threadId);
  }
  const subscription = notifications.addNotificationResponseReceivedListener(handle);
  handle(notifications.getLastNotificationResponse());
  return () => subscription.remove();
}

export async function sendModelAlert(modelName: string, ready: boolean) {
  if (!Notifications) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: ready ? 'Offline model ready' : 'Model download failed', body: modelName },
    trigger: Platform.OS === 'android' ? { channelId } : null,
  });
}
