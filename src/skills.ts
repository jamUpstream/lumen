import { parseDocument } from 'yaml';

export type Skill = { name: string; description: string; instructions: string; source: string };
export type SkillImportRequest = { link: string; automatic?: boolean; name?: string };
export type SkillRange = { start: number; end: number };
export const maxSkillBytes = 64 * 1024;

export const builtInSkills: Skill[] = [
  { name: 'summarize', source: '', description: 'Pull out the main points and any next steps.',
    instructions: 'Summarize the supplied material faithfully. Lead with the main takeaway, then list the key points. Include decisions and next steps when the source states them. Keep names, dates, and numbers accurate.' },
  { name: 'rewrite', source: '', description: 'Rewrite text for the audience, format, and tone you ask for.',
    instructions: 'Rewrite the supplied text for the requested audience, tone, and format. Preserve the meaning and factual details. Return the rewrite without commentary unless the user asks for feedback.' },
];

export function availableSkills(installed: Skill[]) {
  return [...installed, ...builtInSkills.filter((skill) => !installed.some(({ name }) => name === skill.name))];
}

const slashBoundary = /^(?:$|[\s,!?;:)\]}]|\.(?![\p{L}\p{N}]))/u;

export function skillPrefixAt(text: string, caret: number) {
  const before = text.slice(0, caret).match(/(?:^|[\s(])\/([a-z0-9-]*)$/iu);
  if (!before) return undefined;
  const end = caret + (text.slice(caret).match(/^[a-z0-9-]+/iu)?.[0].length ?? 0);
  if (!slashBoundary.test(text.slice(end))) return undefined;
  return { start: caret - before[1].length - 1, end, query: before[1].toLowerCase() };
}

export function explicitSkill(text: string, skills: Skill[]) {
  for (const match of text.matchAll(/(?:^|[\s(])\/([a-z0-9-]+)/giu)) {
    const end = match.index + match[0].length;
    if (!slashBoundary.test(text.slice(end))) continue;
    const skill = skills.find(({ name }) => name === match[1].toLowerCase());
    if (skill) return { skill, start: end - match[1].length - 1, end };
  }
  return undefined;
}

export function insertSkillCommand(draft: string, { start, end }: SkillRange, name: string) {
  const before = draft.slice(0, start);
  const after = draft.slice(end);
  const leadingSpace = before && !/[\s(]$/u.test(before) ? ' ' : '';
  const trailingSpace = !after || !slashBoundary.test(after) ? ' ' : '';
  const command = `${before}${leadingSpace}/${name}${trailingSpace}`;
  return { text: command + after, caret: command.length + (trailingSpace ? 0 : Math.min(1, after.length)) };
}

const routingStopWords = new Set(('about after also and any are based can could create build make generate write way did does for from give help how into just ' +
  'more need only our out over please should show skill some task tell than that the their them then these they thing this those ' +
  'through use used user using wants want was were what when where which who will with would you your').split(' '));
const termAliases = new Map(Object.entries({
  auditing: 'audit', categorizing: 'categorize', categorise: 'categorize', classifying: 'classify', coding: 'code', drafting: 'draft',
  editing: 'edit', extracting: 'extract', frontend: 'interface', gui: 'interface', organizing: 'organize', organise: 'organize',
  paraphrase: 'rewrite', proofreading: 'proofread', rephrase: 'rewrite', reviewing: 'review', summarise: 'summarize', summarizing: 'summarize',
  summary: 'summarize', translating: 'translate', translation: 'translate', ui: 'interface',
}));

function skillWords(text: string) {
  return (text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? []);
}

function topicTerms(text: string) {
  return skillWords(text).flatMap((word) => {
    if (routingStopWords.has(word)) return [];
    const singular = word.length >= 5 ? word.replace(/ies$/u, 'y').replace(/(?<![siu])s$/u, '') : word;
    return singular.length >= 3 ? [termAliases.get(word) ?? termAliases.get(singular) ?? singular] : [];
  });
}

export function matchRequestedSkill(text: string, skills: Skill[]) {
  const taskText = text.split(/\r?\n\s*(?:\r?\n|```|~~~)/u, 1)[0].slice(0, 1200);
  const request = skillWords(taskText).join(' ').replace(/^(?:hey lumen )?(?:(?:can|could|would) you )?(?:please )?/, '');
  const blocked = [...taskText.matchAll(/\b(?:do not|don['’]t|without|no)\s+(?:(?:use|using|apply|applying)\s+)?(?:(?:the|any|all)\s+)?(?:\/)?([^.!?;\n]+)/giu)]
    .map(([, phrase]) => skillWords(phrase).join(' '));
  const startsWith = (phrase: string, prefix: string) => phrase === prefix || phrase.startsWith(`${prefix} `);
  if (blocked.some((phrase) => startsWith(phrase, 'skill') || startsWith(phrase, 'skills') || startsWith(phrase, 'design skills'))) return undefined;
  const candidates = skills.filter(({ name }) => !blocked.some((phrase) => startsWith(phrase, name.replace(/-/g, ' '))));
  const named = request.match(/^(?:use|run|apply|with) (?:the )?(.+)$/)?.[1];
  const direct = candidates.filter(({ name }) => {
    const phrase = name.replace(/-/g, ' ');
    return named ? startsWith(named, phrase) : startsWith(request, `${phrase} skill`);
  }).sort((a, b) => b.name.length - a.name.length)[0];
  if (direct) return direct;

  const builtin = /^(?:summari[sz]e|(?:give me|make) (?:a |the )?summary)\b/u.test(request) ? 'summarize'
    : /^(?:rewrite|rephrase|reword|paraphrase)\b/u.test(request) ? 'rewrite' : undefined;
  const task = /^(?:(?:i (?:want|need) you to|help me|let s) )?(?:build|brainstorm|categorize|classify|convert|clean|check|compare|compose|create|design|develop|draft|edit|extract|find|fix|flag|format|generate|give me|group|identify|improve|implement|list|make|optimi[sz]e|organi[sz]e|plan|polish|prepare|proofread|redesign|refactor|remove|restyle|review|sort|structure|suggest|translate|turn|update|write|analy[sz]e|audit)\b/u.test(request);
  const interfaceTask = requestsInterfaceDesign(taskText);
  if (!builtin && !task && !interfaceTask) return undefined;

  const query = topicTerms(request);
  const words = new Set(query);
  const orderedQuery = ` ${query.join(' ')} `;
  const ranked = candidates.flatMap((skill) => {
    const exclusions: string[] = [];
    const metadata = /^Imported from .+\.$/u.test(skill.description)
      ? skill.instructions.replace(/^#[^\n]+\r?\n\s*/u, '').slice(0, 280) : skill.description;
    const description = metadata.replace(/\b(?:do not use|don['’]t use|never use|skip|not intended|not)\s+(?:this skill\s+)?(?:for|when|on)\s+([^.!?;\n]+)/giu,
      (_, excluded: string) => { exclusions.push(excluded); return ''; });
    if (exclusions.some((excluded) => {
      const terms = [...new Set(topicTerms(excluded))];
      const overlap = terms.filter((term) => words.has(term)).length;
      return terms.length > 0 && overlap >= Math.min(2, terms.length);
    })) return [];
    const name = topicTerms(skill.name);
    const terms = topicTerms(description);
    const matches = [...new Set([...terms, ...name])].filter((term) => words.has(term));
    const matchingName = name.length > 1 && orderedQuery.includes(` ${name.join(' ')} `);
    const phrase = terms.some((term, index) => index > 0 && terms[index - 1] !== term && orderedQuery.includes(` ${terms[index - 1]} ${term} `));
    if (matches.length < 2 && skill.name !== builtin) {
      return interfaceTask && skill.name === 'impeccable' ? [{ skill, score: 2 }] : [];
    }
    const score = matches.length * 2 + (matchingName ? 4 : 0) + (phrase ? 3 : 0) + (skill.name === builtin ? 3 : 0);
    return [{ skill, score }];
  }).sort((a, b) => b.score - a.score);

  return ranked.length === 1 || (ranked.length > 1 && ranked[0].score - ranked[1].score >= 2) ? ranked[0].skill : undefined;
}

export function requestsInterfaceDesign(text: string) {
  const request = text.trim().replace(/^(?:hey lumen[, ]+)?(?:(?:can|could|would) you )?(?:please )?/iu, '');
  if (/^(?:how|what|why|where|is|does|explain|describe|list|compare)\b/iu.test(request)) return false;
  const task = /\b(?:build|create|generate|design|develop|write|make|improve|polish|redesign|restyle|update|fix|add|implement)\b/iu.test(request);
  const webCode = /\b(?:html|css)\b/iu.test(request);
  const surface = /\b(?:ui|gui|front[- ]?end|user interface|web ?app|web ?page|website|landing page|keypad|dashboard)\b/iu.test(request)
    || (webCode && /\b(?:calculator|app|page)\b/iu.test(request))
    || (/\bbuttons?\b/iu.test(request) && /\b(?:larger|smaller|mobile|spacing|contrast|accessible)\b/iu.test(request));
  return (task && surface && (webCode || !/\b(?:cli|command[- ]line|terminal|backend|headless|console)\b/iu.test(request)))
    || (webCode && surface && /^(?:a |an )?(?:basic |simple )?(?:html (?:gui |ui )?)?(?:calculator|web ?app|website|landing page|dashboard)\b/iu.test(request));
}

function skillSlug(name: string) {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function skillImportRequest(message: string): SkillImportRequest | undefined {
  const slash = message.match(/^\/install(?:\s+([\s\S]+))?$/i);
  if (slash) return { link: slash[1]?.trim() ?? '', automatic: !!slash[1]?.trim() };
  if (/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(?:\/(?:blob|tree)\/[^\s]+)?\/?$/i.test(message)) return { link: message };

  const links = message.match(/https:\/\/github\.com\/[^\s<>`"\])]+/gi) ?? [];
  const intent = message.replace(/https:\/\/github\.com\/[^\s<>`"\])]+/gi, ' ')
    .replace(/^[\s<>`"[\]().,!?:]+/, '').replace(/\s+/g, ' ').trim();
  const instruction = intent.match(/^(?:hey lumen[, ]+)?(?:(?:can|could|would) you )?(?:please )?(?:(?:check|inspect|review)(?: (?:this|that|the) skill)?(?: first)?(?: and(?: then)?|,? then) )?(?:install|import|add)\b\s*(.*)$/i)?.[1];
  if (instruction === undefined || (!/\bskill\b/i.test(instruction) &&
    (!links.length || !/^(?:(?:this|it|that)\s*)?(?:for me)?[.,!?\s]*$/i.test(instruction)))) return undefined;
  const named = instruction.match(/^(.+?)\s+skill\b/i)?.[1].replace(/^(?:the|a|an|this|that)\b\s*/i, '');
  const name = named ? skillSlug(named) : undefined;
  return links.length === 1 ? { link: links[0].replace(/[.,!?;]+$/, ''), automatic: true, name } : { link: '' };
}

export function selectSkillCandidate<T extends { path: string }>(matches: T[], request?: SkillImportRequest) {
  if (matches.length === 1) return matches[0];
  if (!request?.automatic) return undefined;
  const named = request.name ? matches.filter(({ path }) => path.split('/').at(-2) === request.name) : [];
  if (named.length === 1) return named[0];

  // Prefer the tool-neutral entry when a repository ships editor-specific variants.
  const repository = request.link.match(/^https:\/\/github\.com\/[\w-]+\/([\w.-]+)\/?(?:[?#].*)?$/i)?.[1];
  const name = request.name ?? (repository && skillSlug(repository.replace(/\.git$/i, '')));
  return name ? matches.find(({ path }) => path === `.agents/skills/${name}/SKILL.md`) : undefined;
}

function splitSkill(text: string) {
  const parts = text.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/);
  if (!parts) {
    if (/^\uFEFF?---[ \t]*\r?\n/.test(text)) throw new Error('The skill has an unclosed YAML header.');
    return { instructions: text.trim() };
  }
  const yaml = parseDocument(parts[1], { schema: 'failsafe' });
  if (yaml.errors.length || yaml.warnings.length) throw new Error('SKILL.md has an invalid YAML header.');
  const header: { name?: unknown; description?: unknown } | undefined = yaml.toJS({ maxAliasCount: 0 });
  return { header, instructions: parts[2].trim() };
}

export function parseSkill(text: string, source: string, filename?: string): Skill {
  const { header, instructions } = splitSkill(text);
  if (!header && !filename) throw new Error('SKILL.md needs a YAML header and instructions.');
  let name = header?.name;
  let description = header?.description;
  if (filename) {
    const title = instructions.match(/^#\s+(.+)$/m)?.[1];
    const base = filename.replace(/\.(?:md|markdown)$/i, '');
    const label = (typeof name === 'string' && name.trim()) || title || base;
    name = (skillSlug(label) || skillSlug(base) || 'imported-skill').slice(0, 64).replace(/-$/, '');
    if (typeof description !== 'string' || !description.trim()) description = `Imported from ${filename}.`;
  }
  if (typeof name !== 'string' || name.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name === 'install') {
    throw new Error('The skill needs a valid, unique slash command name.');
  }
  if (typeof description !== 'string' || !description.trim() || description.length > 1024 || !instructions) {
    throw new Error('The skill needs a description and instructions.');
  }
  return { name, description: description.trim(), instructions, source };
}

export function promptWithSkill(prompt: string, skill?: Skill) {
  if (!skill) return prompt;
  return `You are replying inside Lumen chat. This chat has no project filesystem, terminal, browser, or skill CLI. Use the skill's guidance where it can be applied directly in the reply. Skip steps that require unavailable tools.\n\n` +
    `Skill (${skill.name})\n${skill.instructions}\n\nEnd of skill guidance. The user request takes priority. If asked to improve or revise code from an earlier reply, use that code and return the complete updated implementation in a fenced code block. Preserve existing functionality unless the user asks to change it. A command to run elsewhere is not a revised implementation. If the source is missing, ask for it.\n\n` +
    `User request\n${prompt}`;
}

export function requestsSkillRevision(text: string) {
  return !/\b(?:(?:what|which)|(?:show|give)(?: me)?(?: the)?) (?:cli |shell |terminal )?command\b/iu.test(text) &&
    /\b(?:improve|update|change|fix|restyle|redesign|polish|refine|adjust|edit|revise|modernize|make .+ (?:better|cleaner))\b/iu.test(text);
}

export function isSkillCommandOnly(answer: string, name: string) {
  const command = answer.trim().replace(/^```(?:bash|sh|shell|zsh|powershell|text)?[ \t]*\r?\n/iu, '')
    .replace(/\r?\n```[ \t]*$/u, '').replace(/^`([^`\r\n]+)`$/u, '$1').replace(/^\$\s*/u, '').trim();
  if (!command || command.length > 400 || /[\r\n]/u.test(command)) return false;
  const head = command.replace(/^(?:npx(?:\s+(?:-y|--yes))?|bunx|pnpm\s+dlx|npm\s+exec(?:\s+--)?)\s+/iu, '');
  return head.toLowerCase() === name || head.toLowerCase().startsWith(`${name} `);
}
