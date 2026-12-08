import { Label } from './ui';
import { htmlPreviewDocument, maxHtmlPreviewCharacters } from './reply-html';

export function HtmlPreview({ code }: { code: string }) {
  if (code.length > maxHtmlPreviewCharacters) return <Label muted style={{ padding: 16 }}>
    This file is too large for the inline preview. Use Code options to view or save it.
  </Label>;
  return <iframe title="HTML preview" sandbox="allow-scripts" srcDoc={htmlPreviewDocument(code)}
    style={{ display: 'block', width: '100%', height: '100%', minHeight: 0, border: 0, background: '#fff' }} />;
}
