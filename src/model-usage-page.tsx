import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { onlineProviders } from './groq';
import { type ModelActivity, modelActivityLimit, summarizeModelActivity } from './model-activity';
import { useLumen } from './state';
import { Icon, Label, Notice, Pill } from './ui';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const kindLabel = { reply: 'Chat reply', context: 'Context summary', plan: 'Reply outline', image: 'Image generation' };
const statusLabel = { completed: 'Completed', failed: 'Failed', stopped: 'Stopped' };
const statusIcon = { completed: 'check', failed: 'alert', stopped: 'stop' } as const;

function providerName(provider: ModelActivity['provider']) {
  return provider === 'local' ? 'On device' : provider === 'cloudflare' ? 'Cloudflare' : onlineProviders[provider].name;
}

export function ModelUsagePage() {
  const { colors, preferences: { modelActivity }, groqUsage } = useLumen();
  const [visible, setVisible] = useState(20);
  const summaries = summarizeModelActivity(modelActivity);
  const divider = { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line };
  if (!modelActivity.length) return <Notice icon="usage">Model activity will appear here after your next regular reply or image generation.</Notice>;

  return <>
    <Label muted kind="small">Lumen keeps the last {modelActivityLimit} requests on this device. Token counts appear when a provider reports them.</Label>
    <Label kind="strong" accessibilityRole="header">By model</Label>
    <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.line }]}>
      {summaries.map(({ provider, model, requests, completed, tokens }, index) => (
        <View key={`${provider}:${model}`} style={[styles.row, index > 0 && divider]}>
          <View style={styles.rowContent}>
            <Label kind="strong">{model}</Label>
            <Label kind="small" muted>{providerName(provider)} · {completed.toLocaleString()} completed{tokens !== undefined ? ` · ${tokens.toLocaleString()} reported tokens` : ''}</Label>
          </View>
          <Label kind="small" muted>{requests.toLocaleString()} {requests === 1 ? 'request' : 'requests'}</Label>
        </View>
      ))}
    </View>
    {(groqUsage?.remainingRequests !== undefined || groqUsage?.remainingTokens !== undefined) && <Notice icon="info">
      {['Groq last reported', groqUsage.remainingRequests !== undefined && `${groqUsage.remainingRequests.toLocaleString()} requests remaining today`,
        groqUsage.remainingTokens !== undefined && `${groqUsage.remainingTokens.toLocaleString()} tokens remaining this minute`].filter(Boolean).join(' · ')}
    </Notice>}
    <Label kind="strong" accessibilityRole="header">Request log</Label>
    <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.line }]}>
      {modelActivity.slice(0, visible).map((entry, index) => (
        <View key={`${entry.startedAt}:${index}`} style={[styles.row, index > 0 && divider]}>
          <Icon name={statusIcon[entry.status]} color={entry.status === 'failed' ? colors.dangerText : colors.muted} size={18} />
          <View style={styles.rowContent}>
            <Label kind="strong">{entry.model}</Label>
            <Label kind="small" muted>{providerName(entry.provider)} · {kindLabel[entry.kind]} · {statusLabel[entry.status]}</Label>
            <Label kind="small" muted>{date.format(entry.startedAt)} · {(entry.durationMs / 1000).toFixed(1)} s{entry.tokens !== undefined ? ` · ${entry.tokens.toLocaleString()} tokens` : ''}</Label>
          </View>
        </View>
      ))}
    </View>
    {visible < modelActivity.length && <Pill label="Show older requests" onPress={() => setVisible((count) => count + 20)} />}
  </>;
}

const styles = StyleSheet.create({
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  rowContent: { flex: 1, minWidth: 0, gap: 2 },
});
