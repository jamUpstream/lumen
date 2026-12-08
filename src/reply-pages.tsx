import { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sheetScrollIndicators } from './overlay';
import { replyPages } from './reply-display';
import { useLumen } from './state';
import { responseType } from './theme';
import { IconButton, Label } from './ui';

export function ReplyPages({ source, code = false, wrap = true }: { source: string; code?: boolean; wrap?: boolean }) {
  const { colors, preferences } = useLumen();
  const { bottom } = useSafeAreaInsets();
  const pages = useMemo(() => replyPages(source), [source]);
  const [index, setIndex] = useState(0);
  const page = Math.min(index, pages.length - 1);
  if (page < 0) return null;
  const type = code ? styles.code : responseType(preferences.responseFont, preferences.interfaceFont);
  const text = <Text selectable style={[styles.text, type, { color: colors.ink }]}>{pages[page]}</Text>;

  return <View style={styles.fill}>
    <ScrollView key={page} style={styles.fill} contentContainerStyle={styles.content} nestedScrollEnabled {...sheetScrollIndicators}>
      {code && !wrap ? <ScrollView horizontal nestedScrollEnabled {...sheetScrollIndicators}>{text}</ScrollView> : text}
    </ScrollView>
    {pages.length > 1 && <View style={[styles.controls, { borderColor: colors.line, paddingBottom: bottom + 4 }]}>
      <IconButton icon="back" label="Previous page" size={44} disabled={page === 0} onPress={() => setIndex(page - 1)} />
      <Label kind="small" accessibilityLiveRegion="polite">Page {page + 1} of {pages.length}</Label>
      <IconButton icon="chevron" label="Next page" size={44} disabled={page === pages.length - 1} onPress={() => setIndex(page + 1)} />
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  content: { padding: 16 },
  text: { fontSize: 15, lineHeight: 23, ...Platform.select({ web: { overflowWrap: 'anywhere' } }) },
  code: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13, lineHeight: 21 },
  controls: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16,
    paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth },
});
