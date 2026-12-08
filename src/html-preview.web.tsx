import { htmlPreviewDocument } from './reply-html';

export function HtmlPreview({ code }: { code: string }) {
  return <iframe title="HTML preview" sandbox="allow-scripts" srcDoc={htmlPreviewDocument(code)}
    style={{ display: 'block', width: '100%', height: '100%', minHeight: 0, border: 0, background: '#fff' }} />;
}
