const markdownCharacters = 8_000;
const markdownLines = 160;
const pageCharacters = 5_000;
const pageLines = 100;

function chunkEnd(source: string, start: number, characters: number, lines: number) {
  const limit = Math.min(source.length, start + characters);
  let previousBreak = -1;
  for (let index = start; index < limit; index++) {
    if (source[index] !== '\n') continue;
    previousBreak = index + 1;
    if (--lines === 0) return previousBreak;
  }
  if (limit === source.length) return limit;
  if (previousBreak >= start + characters / 2) return previousBreak;
  // Keep the two UTF-16 units of an emoji or other supplementary character together.
  const next = source.charCodeAt(limit);
  return next >= 0xdc00 && next <= 0xdfff ? limit - 1 : limit;
}

export function isLongReply(source: string) {
  return source.length > markdownCharacters || chunkEnd(source, 0, markdownCharacters, markdownLines) < source.length;
}

export function replyExcerpt(source: string, characters = 2_400, lines = 36) {
  return source.slice(0, chunkEnd(source, 0, characters, lines));
}

export function replyPages(source: string) {
  const pages: string[] = [];
  for (let start = 0; start < source.length;) {
    const end = chunkEnd(source, start, pageCharacters, pageLines);
    pages.push(source.slice(start, end));
    start = end;
  }
  return pages;
}

export function fencedReplyArtifact(source: string, format: 'html' | 'markdown') {
  const delimiter = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?$/gmu;
  let opening: { marker: string; language: string; start: number } | undefined;
  for (const match of source.matchAll(delimiter)) {
    const [, marker, info] = match;
    if (!opening) {
      opening = { marker, language: info.trim().split(/\s+/u)[0].toLowerCase(), start: match.index + match[0].length + 1 };
      continue;
    }
    if (info.trim() || marker[0] !== opening.marker[0] || marker.length < opening.marker.length) continue;
    const matches = opening.language === format || (format === 'markdown' && opening.language === 'md');
    if (matches) return source.slice(opening.start, match.index).replace(/\r?\n$/u, '');
    opening = undefined;
  }
}
