import { Highlight, type PrismTheme } from 'prism-react-renderer';
import { Fragment, type ReactNode, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { saveArtifact, shareArtifact } from './artifact-export';
import { artifactFile } from './artifact-file';
import { CopyControl } from './copy-control';
import { HtmlPreview } from './html-preview';
import { Overlay, sheetScrollIndicators } from './overlay';
import { isLongReply, replyExcerpt } from './reply-display';
import { ReplyPages } from './reply-pages';
import { useLumen } from './state';
import { useToast } from './toast-state';
import { Action, Header, Icon, IconButton, Label } from './ui';

const monospace = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
const languageNames: Record<string, string> = {
  md: 'Markdown', markdown: 'Markdown', html: 'HTML', css: 'CSS', js: 'JavaScript', javascript: 'JavaScript',
  ts: 'TypeScript', typescript: 'TypeScript', jsx: 'JSX', tsx: 'TSX', json: 'JSON', xml: 'XML',
  py: 'Python', python: 'Python', text: 'Plain text', plaintext: 'Plain text',
};
type CodeBlock = { code: string; language: string };
type CodePreview = { title: string; kind: 'HTML' | 'Markdown'; markdown?: (code: string) => ReactNode };

export function ReplyCode({ code, language, renderMarkdown, showPreview = true, embedded = false }: CodeBlock & {
  renderMarkdown?: (code: string) => ReactNode; showPreview?: boolean; embedded?: boolean;
}) {
  const { colors } = useLumen();
  const [expanded, setExpanded] = useState<'code' | 'preview' | null>(null);
  const excerpt = useMemo(() => embedded ? code : replyExcerpt(code), [code, embedded]);
  const htmlTitle = code.match(/<title\b[^>]*>\s*([^<>]{1,90})<\/title\s*>/iu)?.[1].trim();
  const markdownTitle = code.match(/^#\s+(.{1,90})$/mu)?.[1].trim();
  const preview: CodePreview | undefined = !showPreview || !code.trim() ? undefined
    : language === 'html' ? { title: htmlTitle || 'HTML preview', kind: 'HTML' }
    : (language === 'md' || language === 'markdown') && renderMarkdown
      ? { title: markdownTitle || 'Markdown document', kind: 'Markdown', markdown: renderMarkdown } : undefined;
  function open(mode: 'code' | 'preview') {
    Keyboard.dismiss();
    setExpanded(mode);
  }
  return (
    <View style={styles.codeGroup}>
      <View testID="reply-code" style={[styles.block, { backgroundColor: colors.bar, borderColor: colors.line }]}>
        <View style={[styles.header, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Label muted kind="small" numberOfLines={1} style={styles.language}>{language || 'Code'}</Label>
          <CopyControl content={code} label="Copy code" />
          {!embedded && <IconButton icon="expand" label="Expand code" size={44} glyphSize={20} solid={false} highlight onPress={() => open('code')} />}
        </View>
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={!embedded} indicatorStyle={colors.dark ? 'white' : 'black'}>
          <CodeText code={excerpt} language={language} />
        </ScrollView>
        {excerpt.length < code.length && <Label muted kind="small" style={styles.excerptNote}>Showing the start of the code</Label>}
      </View>
      {preview && <Action label={`Preview ${preview.title}`} onPress={() => open('preview')} highlightColor={colors.button}
        style={[styles.artifact, { backgroundColor: colors.card, borderColor: colors.line }]}>
        <View style={[styles.artifactIcon, { backgroundColor: colors.soft }]}>
          <Icon name={preview.kind === 'HTML' ? 'code' : 'file'} size={20} color={colors.accentText} />
        </View>
        <View style={styles.language}>
          <Label kind="strong" numberOfLines={2}>{preview.title}</Label>
          <Label kind="small" muted>{preview.kind === 'HTML' ? 'Interactive HTML' : 'Markdown document'}</Label>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Action>}
      {expanded && <CodeSheet code={code} language={language} preview={preview} initialMode={expanded} onClose={() => setExpanded(null)} />}
    </View>
  );
}

function CodeSheet({ code, language, onClose, preview, initialMode }: CodeBlock & {
  onClose: () => void; preview?: CodePreview; initialMode: 'code' | 'preview';
}) {
  const { colors } = useLumen();
  const { bottom } = useSafeAreaInsets();
  const long = useMemo(() => isLongReply(code), [code]);
  const [wrap, setWrap] = useState(long);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mode, setMode] = useState(initialMode);
  const [exporting, setExporting] = useState(false);
  const showToast = useToast();
  const [savedSource, setSavedSource] = useState<string>();
  const exportInProgress = useRef(false);
  const showingPreview = mode === 'preview' && !!preview;
  const displayLanguage = Object.hasOwn(languageNames, language) ? languageNames[language]
    : language.charAt(0).toUpperCase() + language.slice(1);
  const title = showingPreview ? preview.title : displayLanguage ? `${displayLanguage} code` : 'Code';
  const wrapAction = wrap ? 'Turn off line wrap' : 'Wrap long lines';
  const text = <CodeText code={code} language={language} numbered wrap={wrap} />;

  async function openSavedFile(open: () => Promise<string | undefined>) {
    try {
      const source = await open();
      if (source !== undefined) {
        setSavedSource(source);
        setMode('preview');
      }
    } catch {
      showToast('Couldn’t open the saved file. Check the folder you chose.', 'error');
    }
  }

  async function exportFile(action: 'save' | 'share') {
    if (!preview || exportInProgress.current) return;
    exportInProgress.current = true;
    setMenuOpen(false);
    setExporting(true);
    try {
      const file = artifactFile(preview.kind, preview.title, code);
      if (action === 'save') {
        const result = await saveArtifact(file);
        if (result) {
          const open = result.open;
          showToast(result.message, 'success', open ? {
            label: 'Open', onPress: () => { void openSavedFile(open); },
          } : undefined);
        }
      } else {
        const message = await shareArtifact(file);
        if (message) showToast(message, 'error');
      }
    } catch {
      showToast(`Couldn’t ${action} this file. Try again.`, 'error');
    } finally {
      exportInProgress.current = false;
      setExporting(false);
    }
  }

  return <Overlay kind="full-sheet" scrollableSheet onClose={onClose} preventDismiss={exporting} backKeepsSheetOpen={menuOpen} onBack={() => {
    if (!menuOpen) return false;
    setMenuOpen(false);
    return true;
  }} sheetHeader={(close) => (
    <Header>
      <IconButton icon="close" label="Close code sheet" size={44} disabled={exporting} solid={false} highlight onPress={() => close()} />
      <Label kind="strong" accessibilityRole="header" numberOfLines={2} style={styles.sheetTitle}>{title}</Label>
      <View style={styles.actions}>
        <CopyControl content={code} label="Copy expanded code" />
        <IconButton icon="more" label={menuOpen ? 'Close code options' : 'Code options'} size={44} solid={false} highlight
          selected={menuOpen} disabled={exporting} onPress={() => setMenuOpen(!menuOpen)} />
      </View>
    </Header>
  )}>
    {() => (
      <View style={[styles.sheetBody, { backgroundColor: colors.bar, borderColor: colors.line }]}>
        {showingPreview && preview.kind === 'HTML' ? (
          <View style={{ flex: 1, paddingBottom: bottom }}><HtmlPreview code={savedSource ?? code} /></View>
        ) : showingPreview && isLongReply(savedSource ?? code) ? (
          <ReplyPages source={savedSource ?? code} />
        ) : showingPreview ? (
          <ScrollView contentContainerStyle={[styles.document, { paddingBottom: bottom + 16 }]}
            nestedScrollEnabled {...sheetScrollIndicators}>{preview.markdown?.(savedSource ?? code)}</ScrollView>
        ) : long ? <ReplyPages source={code} code wrap={wrap} /> : <ScrollView testID="expanded-code" nestedScrollEnabled {...sheetScrollIndicators}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: bottom + 16 }}>
          {wrap ? text : (
            <ScrollView horizontal nestedScrollEnabled {...sheetScrollIndicators}>
              {text}
            </ScrollView>
          )}
        </ScrollView>}
        {menuOpen && <>
          <Pressable accessible={false} focusable={false} style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
          <View style={[styles.menu, { backgroundColor: colors.card, borderColor: colors.line }]}>
            {preview && <Action label={showingPreview ? 'View code' : 'Open preview'} style={styles.menuItem}
              highlightColor={colors.button} onPress={() => {
                setMode(showingPreview ? 'code' : 'preview');
                setSavedSource(undefined);
                setMenuOpen(false);
              }}>
              <Icon name={showingPreview ? 'code' : 'eye'} size={18} />
              <Label style={styles.menuLabel}>{showingPreview ? 'View code' : 'Open preview'}</Label>
            </Action>}
            {!showingPreview && <Action label={wrapAction} style={styles.menuItem} highlightColor={colors.button} onPress={() => {
              setWrap(!wrap);
              setMenuOpen(false);
            }}>
              <Icon name="wrap" size={18} />
              <Label style={styles.menuLabel}>{wrapAction}</Label>
            </Action>}
            {preview && <>
              <Action label="Save file" style={styles.menuItem} highlightColor={colors.button} onPress={() => { void exportFile('save'); }}>
                <Icon name="download" size={18} />
                <Label style={styles.menuLabel}>Save file</Label>
              </Action>
              <Action label="Share file" style={styles.menuItem} highlightColor={colors.button} onPress={() => { void exportFile('share'); }}>
                <Icon name="share" size={18} />
                <Label style={styles.menuLabel}>Share file</Label>
              </Action>
            </>}
          </View>
        </>}
      </View>
    )}
  </Overlay>;
}

function CodeText({ code, language, numbered = false, wrap = false }: CodeBlock & { numbered?: boolean; wrap?: boolean }) {
  const { colors } = useLumen();
  const theme = useMemo<PrismTheme>(() => {
    const dark = colors.dark;
    return {
      plain: { color: colors.ink, backgroundColor: colors.bar },
      styles: [
        { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: dark ? '#a4b3c7' : '#505e70' } },
        { types: ['keyword', 'operator', 'tag'], style: { color: dark ? '#d3acfa' : '#7131aa' } },
        { types: ['string', 'attr-value', 'selector'], style: { color: dark ? '#b5dc91' : '#376519' } },
        { types: ['number', 'boolean', 'constant'], style: { color: dark ? '#f1b878' : '#924613' } },
        { types: ['function', 'class-name', 'builtin', 'property', 'attr-name'], style: { color: dark ? '#85ccf5' : '#085d86' } },
      ],
    };
  }, [colors]);

  return <Highlight code={code} language={language || 'text'} theme={theme}>
    {({ tokens, getTokenProps }) => {
      const renderLine = (line: (typeof tokens)[number]) => line.filter((token) => !token.empty).map((token, tokenIndex) => {
        const { children, style } = getTokenProps({ token });
        return <Text key={tokenIndex} style={{ color: style?.color ?? colors.ink }}>{children}</Text>;
      });

      if (numbered) {
        const digits = Math.max(2, String(tokens.length).length);
        return <View style={styles.lines}>
          {tokens.map((line, index) => (
            <View key={index} style={styles.line}>
              <Text aria-hidden style={[styles.code, { color: colors.muted }]}>{String(index + 1).padStart(digits)}</Text>
              <Text selectable style={[styles.code, { color: colors.ink }, wrap && styles.wrap]}>{renderLine(line)}</Text>
            </View>
          ))}
        </View>;
      }

      return <Text selectable style={[styles.code, styles.preview, { color: colors.ink }]}>
        {tokens.map((line, index) => <Fragment key={index}>{index > 0 && '\n'}{renderLine(line)}</Fragment>)}
      </Text>;
    }}
  </Highlight>;
}

const styles = StyleSheet.create({
  codeGroup: { gap: 8 },
  artifact: { flexDirection: 'row', justifyContent: 'flex-start', gap: 12, padding: 12, minHeight: 64,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 14 },
  artifactIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  block: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 13, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 13, paddingRight: 4,
    borderBottomWidth: StyleSheet.hairlineWidth },
  language: { flex: 1 },
  code: { fontFamily: monospace, fontSize: 13, lineHeight: 21 },
  preview: { padding: 12 },
  excerptNote: { paddingHorizontal: 12, paddingBottom: 10 },
  sheetTitle: { flex: 1, fontSize: 18, lineHeight: 24 },
  actions: { flexDirection: 'row' },
  sheetBody: { flex: 1, minHeight: 0, borderTopWidth: StyleSheet.hairlineWidth },
  document: { padding: 16 },
  lines: { paddingHorizontal: 14 },
  line: { flexDirection: 'row', alignItems: 'flex-start', columnGap: 12 },
  wrap: { flex: 1, minWidth: 0, ...Platform.select({ web: { overflowWrap: 'anywhere' } }) },
  menu: { position: 'absolute', top: 8, right: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14,
    padding: 4, width: 216, maxWidth: '90%', boxShadow: '0px 6px 20px rgba(0, 0, 0, 0.19)' },
  menuItem: { flexDirection: 'row', justifyContent: 'flex-start', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 10 },
  menuLabel: { flexShrink: 1 },
});
