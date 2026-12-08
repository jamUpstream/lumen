import Markdown, { createMarkdownIt, type ASTNode, type MarkdownStyleMap, type RenderRules } from '@ronradtke/react-native-markdown-display';
import { Fragment, memo, type ReactNode, useMemo, useState } from 'react';
import { Keyboard, Linking, Platform, ScrollView, StyleSheet, Text, type TextProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CopyControl } from './copy-control';
import { Overlay, sheetScrollIndicators } from './overlay';
import { ReplyCode } from './reply-code';
import { fencedReplyArtifact, isLongReply, replyExcerpt } from './reply-display';
import { hasHtmlMarkup, normalizeChatReply, type ReplyFormat, standaloneHtml } from './reply-html';
import { ReplyPages } from './reply-pages';
import { useLumen } from './state';
import { responseType } from './theme';
import { Action, Header, Icon, IconButton, Label } from './ui';

const parser = createMarkdownIt({ typographer: false });
const ParsedMarkdown = memo(Markdown);
const monospace = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

function SelectableText(props: TextProps) {
  return <Text {...props} selectable />;
}

function isTextParagraph(node: ASTNode) {
  return node.type === 'paragraph' && node.children.every(({ type }) => type === 'textgroup' || type === 'hardbreak');
}

const renderHeading: NonNullable<RenderRules[string]> = (node, children, _parents, styles) => (
  <SelectableText key={node.key} accessibilityRole="header" style={[styles[node.type], layout.heading]}>
    {children}
  </SelectableText>
);

const rules: RenderRules = {
  heading1: renderHeading,
  heading2: renderHeading,
  heading3: renderHeading,
  heading4: renderHeading,
  heading5: renderHeading,
  heading6: renderHeading,
  image: (node) => <Label key={node.key} muted>{node.content || 'Image'}</Label>,
  link: (node, children, _parents, styles) => (
    <Text key={node.key} accessibilityRole="link" style={styles.link} onPress={() => openLink(node.attributes.href)}>{children}</Text>
  ),
  paragraph: (node, children, [parent], styles) => parent?.type === 'body' && isTextParagraph(node)
    ? <Fragment key={node.key}>{children}</Fragment>
    : <View key={node.key} style={styles._VIEW_SAFE_paragraph}>{children}</View>,
  body: (node, children, _parents, styles) => {
    const blocks: ReactNode[] = [];
    let start = 0;
    // Android selection stays in one Text view. Keep neighboring prose in the same view.
    while (start < children.length) {
      if (!isTextParagraph(node.children[start])) {
        blocks.push(children[start]);
        start += 1;
        continue;
      }

      let end = start + 1;
      while (end < children.length && isTextParagraph(node.children[end])) end += 1;
      blocks.push(
        <SelectableText key={node.children[start].key} style={styles.body}>
          {children.slice(start, end).map((paragraph, index) => (
            <Fragment key={node.children[start + index].key}>
              {index > 0 && '\n\n'}{paragraph}
            </Fragment>
          ))}
        </SelectableText>,
      );
      start = end;
    }
    return <View style={styles._VIEW_SAFE_body}>{blocks}</View>;
  },
};
function openLink(url?: string) {
  if (url && /^https?:\/\//i.test(url)) void Linking.openURL(url).catch(() => {});
  return false;
}

const layout = StyleSheet.create({
  heading: { alignSelf: 'stretch', minWidth: 0 },
  reader: { padding: 16, flexGrow: 1 },
  readerTitle: { flex: 1, fontSize: 18 },
  expand: { alignSelf: 'flex-start' },
  expandButton: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, minHeight: 44, borderRadius: 10 },
  table: { minWidth: 0, flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, overflow: 'hidden' },
});

function ExpandContent({ title, children, source, paged = false }: {
  title: string; children?: ReactNode; source?: string; paged?: boolean;
}) {
  const { colors } = useLumen();
  const { bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  return <>
    <Action label={`Expand ${title.toLowerCase()}`} containerStyle={layout.expand} style={layout.expandButton}
      highlightColor={colors.button} onPress={() => { Keyboard.dismiss(); setOpen(true); }}>
      <Icon name="expand" size={16} color={colors.accentText} />
      <Label kind="small" muted>Expand {title.toLowerCase()}</Label>
    </Action>
    {open && <Overlay kind="full-sheet" scrollableSheet onClose={() => setOpen(false)} sheetHeader={(close) => (
      <Header>
        <IconButton icon="close" label={`Close ${title.toLowerCase()}`} size={44} solid={false} highlight onPress={() => close()} />
        <Label kind="strong" accessibilityRole="header" style={layout.readerTitle}>{title}</Label>
        {source !== undefined && <CopyControl label="Copy expanded reply" content={source} />}
      </Header>
    )}>
      {() => paged && source !== undefined ? <ReplyPages source={source} />
        : <ScrollView contentContainerStyle={[layout.reader, { paddingBottom: bottom + 16 }]} nestedScrollEnabled
        {...sheetScrollIndicators}>{children}</ScrollView>}
    </Overlay>}
  </>;
}

function ReplyTable({ children, columns, expanded }: { children: ReactNode; columns: number; expanded: boolean }) {
  const { colors } = useLumen();
  const table = (insideSheet: boolean) => <ScrollView horizontal nestedScrollEnabled contentContainerStyle={{ flexGrow: 1 }}
    showsHorizontalScrollIndicator={!insideSheet}>
    <View style={[layout.table, { minWidth: Math.max(1, columns) * 108, borderColor: colors.line }]}>{children}</View>
  </ScrollView>;
  return <View>
    {table(expanded)}
    {!expanded && <ExpandContent title="Table">{table(true)}</ExpandContent>}
  </View>;
}

type ReplyProps = { content: string; format?: ReplyFormat; expanded?: boolean; showArtifacts?: boolean; streaming?: boolean };

export function MarkdownReply({ streaming, ...props }: ReplyProps) {
  const { content, expanded, format = 'chat', showArtifacts = true } = props;
  const long = useMemo(() => !streaming && isLongReply(content), [content, streaming]);
  if (!streaming && !long) return <FormattedReply {...props} />;
  return <BoundedReply content={content} format={format} streaming={streaming} expanded={expanded} showArtifacts={showArtifacts} />;
}

function BoundedReply({ content, format = 'chat', expanded, showArtifacts, streaming }: ReplyProps) {
  const artifact = useMemo(() => {
    if (streaming || !showArtifacts || format === 'chat') return;
    const code = (format === 'html' ? standaloneHtml(content) : undefined) ?? fencedReplyArtifact(content, format);
    if (code && (format === 'markdown' || hasHtmlMarkup(code))) return { code, language: format };
  }, [content, format, showArtifacts, streaming]);
  if (expanded) return <ReplyPages source={content} />;
  const text = replyExcerpt(content);
  return <>
    {artifact ? <ReplyCode code={artifact.code} language={artifact.language} renderMarkdown={(source) =>
      <MarkdownReply content={source} expanded showArtifacts={false} />} />
      : <Label kind="response" selectable>{text}{text.length < content.length ? '…' : ''}</Label>}
    {streaming && text.length < content.length && <Label kind="small" muted>Receiving the rest of the reply…</Label>}
    {!streaming && <ExpandContent title="Reply" source={content} paged />}
  </>;
}

function FormattedReply({ content, format = 'chat', expanded = false, showArtifacts = true }: ReplyProps) {
  const { colors, preferences: { responseFont, interfaceFont } } = useLumen();
  const [multiline, setMultiline] = useState(false);
  const html = useMemo(() => standaloneHtml(content), [content]);
  const markdown = useMemo(() => format === 'html' ? content : normalizeChatReply(content), [content, format]);
  const replyRules = useMemo<RenderRules>(() => {
    const renderMarkdown = (source: string) => <MarkdownReply content={source} expanded showArtifacts={false} />;
    const renderCode = (node: ASTNode, language = '') => <ReplyCode key={`${node.type}-${node.tokenIndex}`}
      code={node.content.replace(/\n$/u, '')} language={language} renderMarkdown={renderMarkdown}
      showPreview={showArtifacts && !expanded && (language !== 'html'
        || (format === 'html' && hasHtmlMarkup(node.content)))} embedded={expanded} />;
    return {
      ...rules,
      fence: (node) => renderCode(node, typeof node.sourceInfo === 'string' ? node.sourceInfo.trim().split(/\s+/u)[0].toLowerCase() : ''),
      code_block: (node) => renderCode(node),
      table: (node, children) => <ReplyTable key={node.key} columns={node.children[0]?.children[0]?.children.length ?? 1}
        expanded={expanded}>{children}</ReplyTable>,
    };
  }, [expanded, format, showArtifacts]);
  const style = useMemo<MarkdownStyleMap>(() => {
    const { fontFamily, fontWeight } = responseType(responseFont, interfaceFont);
    const heading = { ...responseType(responseFont, interfaceFont, 'bold'), color: colors.ink };
    return {
      body: { fontFamily, fontWeight, color: colors.ink, fontSize: 15, lineHeight: 22, rowGap: 10 },
      paragraph: { marginTop: 0, marginBottom: 0 },
      heading1: { ...heading, fontSize: 23, lineHeight: 30 },
      heading2: { ...heading, fontSize: 19, lineHeight: 27 },
      heading3: { ...heading, fontSize: 17, lineHeight: 24 },
      heading4: { ...heading, fontSize: 16, lineHeight: 22 },
      heading5: { ...heading, fontSize: 15, lineHeight: 21 },
      heading6: { ...heading, fontSize: 14, lineHeight: 20 },
      strong: { fontWeight: '700' },
      link: { color: colors.accentText },
      code_inline: { color: colors.ink, backgroundColor: colors.bubble, borderColor: colors.line, fontFamily: monospace,
        padding: 0, paddingHorizontal: 3, paddingVertical: 1 },
      bullet_list: { rowGap: 4 },
      ordered_list: { rowGap: 4 },
      bullet_list_icon: { marginLeft: 2, marginRight: 8 },
      ordered_list_icon: { marginLeft: 2, marginRight: 8 },
      table: { borderColor: colors.line, borderRadius: 8, overflow: 'hidden' },
      thead: { backgroundColor: colors.bubble },
      tr: { borderColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
      th: { fontWeight: '700', padding: 7 },
      td: { padding: 7 },
      blockquote: { backgroundColor: colors.card, borderColor: colors.accent, paddingLeft: 10 },
      hr: { backgroundColor: colors.line },
    };
  }, [colors, interfaceFont, responseFont]);

  if (html) return <ReplyCode code={html} language="html" showPreview={format === 'html' && showArtifacts && !expanded} embedded={expanded} />;

  return <>
    <View onLayout={expanded ? undefined : ({ nativeEvent: { layout: bounds } }) => setMultiline(bounds.height >= 38)}>
      <ParsedMarkdown markdownit={parser} rules={replyRules} textcomponent={SelectableText} colorScheme={colors.dark ? 'dark' : 'light'}
        style={style} onLinkPress={openLink}>{markdown}</ParsedMarkdown>
    </View>
    {!expanded && showArtifacts && multiline && <ExpandContent title="Reply" source={markdown}>
      <MarkdownReply content={markdown} format={format} expanded showArtifacts={false} />
    </ExpandContent>}
  </>;
}
