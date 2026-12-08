import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { sheetScrollIndicators } from './overlay';
import { htmlPreviewDocument } from './reply-html';

const origins = ['*']; // Route every request through the navigation callback, including external schemes.

export function HtmlPreview({ code }: { code: string }) {
  const source = useMemo(() => ({ html: htmlPreviewDocument(code) }), [code]);
  return <WebView source={source} originWhitelist={origins} javaScriptEnabled domStorageEnabled={false}
    {...sheetScrollIndicators}
    allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
    mixedContentMode="never" thirdPartyCookiesEnabled={false} incognito allowsLinkPreview={false}
    onShouldStartLoadWithRequest={({ url }) => /^about:(?:blank|srcdoc)(?:#.*)?$/u.test(url)}
    style={styles.preview} />;
}

const styles = StyleSheet.create({ preview: { flex: 1, backgroundColor: '#fff' } });
