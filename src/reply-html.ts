export type ReplyFormat = 'chat' | 'html' | 'markdown';
export const maxHtmlPreviewCharacters = 128_000;

export function requestedReplyFormat(prompt: string, interfaceTask = false, revisingHtml = false): ReplyFormat {
  const request = prompt.trim().replace(/^(?:\/[\w-]+\s+)?(?:hey lumen[, ]+)?(?:(?:can|could|would) you )?(?:please )?/iu, '');
  if (/\b(?:no html|no (?:need for|need to use) html|without (?:using )?html|(?:don['’]t|do not) (?:use|want|need|return|send|create|make|wrap|format)(?: [^\n.!?,;]*?)?\s+(?:html|as a file)|plain text|(?:reply|answer) (?:directly )?in(?: the)? chat)\b/iu.test(request)) return 'chat';
  if (/\b(?:as|into) (?:(?:an?|a single|one) )?(?:standalone )?html\b/iu.test(request)) return 'html';
  if (/\b(?:as|into) (?:an? )?markdown (?:file|document)\b/iu.test(request)) return 'markdown';
  if (/^(?:how|what|why|where|is|does|explain|describe|list|compare|summarize|review)\b/iu.test(request)) return 'chat';
  if (/\b(?:in|create|generate|write|export|save|return|send|give me) (?:me )?(?:an? |the )?markdown (?:file|document)\b/iu.test(request)) return 'markdown';
  return interfaceTask || revisingHtml
    || /\bin (?:(?:an?|a single|one) )?(?:standalone )?html\b|\b(?:create|generate|write|build|make|return|export|save|send|give me) (?:me )?(?:an? |the )?(?:standalone )?(?:html\b|\.html\b)/iu.test(request)
    ? 'html' : 'chat';
}

export function hasHtmlMarkup(source: string) {
  return /<!doctype\s+html\b|<\/?(?:html|head|body|title|meta|link|style|script|template|main|section|article|header|footer|nav|div|span|p|h[1-6]|ul|ol|li|dl|dt|dd|table|form|button|label|input|textarea|select|img|svg|canvas|video|audio|details|a|hr|br)\b(?:\s[^<>]*|\s*\/?)>/iu.test(source);
}

const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/u;
const htmlFence = /^[ \t]*html(?:\s|$)/iu;

export function normalizeChatReply(content: string) {
  if (!/^ {0,3}(?:`{3,}|~{3,})[ \t]*html(?:\s|$)/imu.test(content)) return content;
  const lines = content.split(/\r?\n/u);
  const removed = new Set<number>();
  for (let start = 0; start < lines.length; start += 1) {
    const opening = fence.exec(lines[start]);
    if (!opening) continue;
    const [, marker, language] = opening;
    const html = htmlFence.test(language);
    let nested: string | undefined;
    let nestedClose = -1;
    let end = start + 1;
    for (; end < lines.length; end += 1) {
      const delimiter = fence.exec(lines[end]);
      if (!delimiter) continue;
      const [, run, info] = delimiter;
      if (nested) {
        if (!info.trim() && run[0] === nested[0] && run.length >= nested.length) {
          nestedClose = end;
          nested = undefined;
        }
      } else if (!info.trim() && run[0] === marker[0] && run.length >= marker.length) {
        break;
      } else if (html && info.trim() && !hasHtmlMarkup(lines.slice(start + 1, end).join('\n'))) {
        nested = run;
      }
    }
    const body = lines.slice(start + 1, end).join('\n');
    if (html && !hasHtmlMarkup(body)) {
      removed.add(start);
      if (end < lines.length) removed.add(end);
      else if (nestedClose >= 0) {
        // A single closer can belong to the nested code block.
        start = nestedClose;
        continue;
      }
    }
    start = end;
  }
  return removed.size ? lines.filter((_, index) => !removed.has(index)).join('\n').trim() : content;
}

export function standaloneHtml(content: string) {
  const text = content.trim();
  return /^(?:<!doctype html\s*>\s*)?<html\b[\s\S]*<\/html\s*>$/iu.test(text) ? text : undefined;
}

// The app owns the outer document. Generated code runs only in the opaque-origin child.
export function htmlPreviewDocument(code: string) {
  const policy = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'";
  const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';
  const page = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}; frame-src 'none'">${viewport}<style>*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}</style>${code.replace(/^\s*<!doctype html\s*>/iu, '')}`;
  const source = page.replace(/&/gu, '&amp;').replace(/"/gu, '&quot;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}; frame-src about:">${viewport}<style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block}</style></head><body><iframe title="HTML result" sandbox="allow-scripts" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" srcdoc="${source}"></iframe></body></html>`;
}
