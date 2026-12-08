type ImageContext = { prompt: string; answer?: string };
type ImageTurn = { prompt: string; imageJobId?: string };

function requestText(message: string) {
  return message.trim().replace(/^(?:hey lumen[,\s]+)?(?:(?:please|kindly)\s+)?(?:(?:can|could|would|will) you\s+|i(?:'d| would) like you to\s+|i want you to\s+)?(?:(?:please|kindly)\s+)?(?:now[,\s]+)?/iu, '');
}

const codeFormat = /\b(?:in|using|with|as)\s+(?:mermaid|python|html|javascript|css|svg code|ascii)\b/iu;
const editAction = /^(?:fix|correct|change|edit|update|adjust|make|turn|switch|set|replace|swap|add|remove|crop|rotate|recolou?r|resize|brighten|darken)\b/iu;
const imageTarget = /\b(?:the|this|that|last|previous|generated|same|original)\s+(?:generated\s+)?(?:image|picture|photo|illustration|artwork)\b/iu;
const visualDetail = /\b(?:colou?rs?|background|foreground|lighting|shadows|composition|palette|contrast|brighter|darker|red|blue|green|yellow|pink|purple|orange|black|white|gr[ae]y|brown|teal)\b/iu;
const editReference = /\b(?:it|its|this|that)\b/iu;
const visualAction = /^(?:crop|rotate|recolou?r|resize|brighten|darken)\b/iu;
const textTarget = /\b(?:code|html|css|javascript|python|app|website|webpage|web page|button|paragraph|sentence|summary)\b/iu;
const correction = /^(?:no\b|i\s+(?:asked for|wanted|meant)\b|(?:it|this|that|the [\p{L}][\p{L}\s]{0,40})\s+should\s+(?:be|have|look)\b)/iu;

function imageEdit(message: string) {
  const request = requestText(message);
  if (codeFormat.test(request)) return;
  const clauses = request.split(/[.!?;,\r\n]+|\s+(?=(?:please|kindly)\s+)/iu).map(requestText);
  const edits = clauses.filter((clause) => editAction.test(clause));
  if (edits.length && imageTarget.test(request)) return 'explicit';
  if (textTarget.test(request)) return;
  if (edits.some((clause) => editReference.test(clause) || visualDetail.test(clause) || visualAction.test(clause))
    || (edits.length && visualDetail.test(request))) return 'follow-up';
  if (!request.includes('?') && visualDetail.test(request)
    && (clauses.some((clause) => correction.test(clause)) || /^[a-z]+\s+instead[.!]?$/iu.test(request))) return 'follow-up';
}

export function imageRevisionPrompt(request: string, previousPrompt: string, limit: number) {
  const prompt = `${request.trim()}\n\nEdit the reference image. Apply the latest correction and keep everything else the same.`;
  const contextLabel = '\n\nPrevious image request for context:\n';
  const available = Math.min(500, limit - prompt.length - contextLabel.length);
  return available > 0 ? prompt + contextLabel + previousPrompt.split('\n\n', 1)[0].slice(0, available) : prompt;
}

export function imageRevisionTarget(message: string, earlier: readonly ImageTurn[]) {
  const revision = imageEdit(message);
  if (!revision) return;
  const index = earlier.findLastIndex(({ imageJobId }) => !!imageJobId);
  if (index < 0) return;
  if (revision === 'explicit' || earlier.slice(index + 1).every(({ prompt }) => !!imageEdit(prompt))) return earlier[index].imageJobId;
}

export function chatImagePrompt(message: string, previous?: ImageContext) {
  const request = requestText(message);
  const visual = /^(?:generate|create|make|design|render|draw|produce)\s+(?:(?:me|us)\s+)?(?:(?:an?|the|some)\s+)?(?:image|picture|illustration|artwork|photo|poster|wallpaper|logo)\b/iu.exec(request);
  if (!visual || /^\s+(?:prompt|generator|generation|editor|processing|recognition|analysis|button|url|file picker|upload|for me when)\b/iu.test(request.slice(visual[0].length))
    || codeFormat.test(request)) return undefined;

  if (!previous || !/^\s+(?:(?:for|from|of)\s+|based on\s+|to illustrate\s+)(?:this|that|the above|the previous)\b/iu.test(request.slice(visual[0].length))) return message;
  const context = [previous.prompt.slice(0, 400), previous.answer?.slice(0, 900)].filter(Boolean).join('\n');
  return `${message}\n\nVisual reference from this conversation:\n${context}`;
}
