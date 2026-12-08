import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { sheetScrollIndicators } from './overlay';
import { htmlPreviewDocument, maxHtmlPreviewCharacters } from './reply-html';
import { Label } from './ui';

const origins = ['*']; // Route every request through the navigation callback, including external schemes.

export function HtmlPreview({ code }: { code: string }) {
  const [failedSource, setFailedSource] = useState<string>();
  const source = useMemo(() => code.length <= maxHtmlPreviewCharacters ? { html: htmlPreviewDocument(code) } : undefined, [code]);
  if (!source || failedSource === code) return <View style={styles.notice}>
    <Label muted>{source ? 'The HTML preview stopped. You can still view or save the file.'
      : 'This file is too large for the inline preview. Use Code options to view or save it.'}</Label>
  </View>;
  function fail() { setFailedSource(code); }
  return <WebView source={source} originWhitelist={origins} javaScriptEnabled domStorageEnabled={false}
    {...sheetScrollIndicators}
    allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
    mixedContentMode="never" thirdPartyCookiesEnabled={false} incognito allowsLinkPreview={false}
    onError={fail} onRenderProcessGone={fail} onContentProcessDidTerminate={fail}
    onShouldStartLoadWithRequest={({ url }) => /^about:(?:blank|srcdoc)(?:#.*)?$/u.test(url)}
    style={styles.preview} />;
}

const styles = StyleSheet.create({ preview: { flex: 1, backgroundColor: '#fff' }, notice: { padding: 16 } });
