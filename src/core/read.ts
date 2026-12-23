/**
 * Files into something a brain can be fed. Each reader gives plain text or light markdown, plus what
 * the file itself says about who and when. The format decides the reader; nothing is guessed from content.
 */
import { basename, extname } from 'node:path';
import { BrainError, type FeedInput } from '../types.js';

type Read = Omit<FeedInput, 'key'> & { key?: string };
type Reader = (bytes: Uint8Array, name: string) => Promise<Read>;

const utf8 = (bytes: Uint8Array) => new TextDecoder().decode(bytes).replace(/^\uFEFF/, '');
const stem = (name: string) => basename(name, extname(name)).replace(/^\d+[-_ ]+/, '').replace(/[-_]+/g, ' ').trim() || name;

const READERS: Record<string, Reader> = {
  '.eml': email, '.msg': outlook, '.vtt': transcript, '.srt': transcript,
  '.md': markdown, '.markdown': markdown, '.txt': markdown,
  '.html': html, '.htm': html, '.docx': word, '.pptx': slides, '.pdf': pdf,
};
export const READABLE = Object.keys(READERS);

/** `key` falls back to the file name, so the same file fed twice from the same place is one source. */
export async function readFileAs(name: string, bytes: Uint8Array): Promise<FeedInput> {
  const reader = READERS[extname(name).toLowerCase()];
  if (!reader) throw new BrainError('invalid', `Cannot read "${basename(name)}". Readable: ${READABLE.join(', ')}.`);
  const read = await reader(bytes, name).catch((e: Error) => { throw new BrainError('invalid', `Could not read "${basename(name)}": ${e.message}`); });
  if (!read.text.trim()) throw new BrainError('invalid', `"${basename(name)}" holds no text. A scanned document needs text recognition first.`);
  return { ...read, key: read.key ?? `file:${basename(name)}` };
}

/** A message id is the same in everyone's mailbox, so two people feeding one email feed it once. */
export const mailKey = (messageId: string): string => `mail:${messageId.trim().replace(/^<|>$/g, '').toLowerCase()}`;

type Address = { name?: string; address?: string; group?: Address[] };
const flat = (a: Address[] = []): Address[] => a.flatMap((x) => x.group ?? [x]);
const person = (a: Address): string => (a.name && a.address ? `${a.name} <${a.address}>` : a.address || a.name || '');

async function email(bytes: Uint8Array, name: string): Promise<Read> {
  const { default: PostalMime } = await import('postal-mime');
  const m = await PostalMime.parse(bytes);
  const people = [m.from, ...flat(m.to as Address[]), ...flat(m.cc as Address[])].filter((a) => a !== undefined).map((a) => person(a as Address)).filter(Boolean);
  return {
    ...(m.messageId ? { key: mailKey(m.messageId) } : {}),
    kind: 'email', title: m.subject?.trim() || stem(name), text: m.text?.trim() || (m.html ? await toMarkdown(m.html) : ''),
    ...(m.from ? { author: person(m.from as Address) } : {}), people, ...(m.date && !Number.isNaN(Date.parse(m.date)) ? { at: new Date(m.date) } : {}),
  };
}

async function outlook(bytes: Uint8Array, name: string): Promise<Read> {
  // The package is CommonJS, so its class lands one level deeper when imported from a module.
  const { default: { default: MsgReader } } = await import('@kenjiuno/msgreader');
  const m = new MsgReader(bytes.slice().buffer).getFileData();
  const from = person({ name: m.senderName, address: m.senderSmtpAddress ?? m.senderEmail });
  const when = m.messageDeliveryTime ?? m.clientSubmitTime;
  return {
    ...(m.messageId ? { key: mailKey(m.messageId) } : {}),
    kind: 'email', title: m.subject?.trim() || stem(name), text: m.body ?? '', ...(from ? { author: from } : {}),
    people: [from, ...(m.recipients ?? []).map((r) => person({ name: r.name, address: r.smtpAddress ?? r.email }))].filter(Boolean),
    ...(when ? { at: new Date(when) } : {}),
  };
}

/** Subtitles, one paragraph per turn. Lines by the same speaker in a row are joined. */
async function transcript(bytes: Uint8Array, name: string): Promise<Read> {
  const turns: { who: string; said: string }[] = [];
  const notes: Record<string, string> = {};
  for (const cue of utf8(bytes).replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    if (/^NOTE\b/.test(cue.trim())) {
      for (const [, label, value] of cue.matchAll(/^(?:NOTE\s+)?(title|date):\s*(.+)$/gim)) notes[label!.toLowerCase()] = value!.trim();
      continue;
    }
    const lines = cue.split('\n');
    const time = lines.findIndex((l) => l.includes('-->'));
    if (time < 0) continue;
    const body = lines.slice(time + 1).join(' ').trim();
    const who = /<v(?:\.[^\s>]+)?\s+([^>]+)>/.exec(body)?.[1]?.trim() ?? /^([\p{L}][\p{L}.'’ -]{1,60}):\s/u.exec(body)?.[1] ?? '';
    const said = body.replace(/<[^>]+>/g, '').replace(who && !body.includes('<v') ? `${who}:` : '', '').trim();
    if (!said) continue;
    const last = turns.at(-1);
    if (last && last.who === who) last.said += ` ${said}`;
    else turns.push({ who, said });
  }
  return {
    kind: 'meeting', title: notes.title ?? stem(name), text: turns.map((t) => (t.who ? `${t.who}: ${t.said}` : t.said)).join('\n\n'),
    people: [...new Set(turns.map((t) => t.who).filter(Boolean))], ...(notes.date && !Number.isNaN(Date.parse(notes.date)) ? { at: new Date(notes.date) } : {}),
  };
}

async function markdown(bytes: Uint8Array, name: string): Promise<Read> {
  const text = utf8(bytes);
  const field = (label: string) => new RegExp(`^${label}:[ \\t]*(.+)$`, 'im').exec(text.slice(0, 1500))?.[1]?.trim();
  const title = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? stem(name);
  const author = field('author');
  const date = field('date') ?? /\b(\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}|\d{4}-\d{2}-\d{2})\b/.exec(title)?.[1];
  return { kind: 'document', title, text, ...(author ? { author } : {}), ...(date && !Number.isNaN(Date.parse(date)) ? { at: new Date(/^\d{4}-/.test(date) ? date : `${date} UTC`) } : {}) };
}

async function toMarkdown(source: string): Promise<string> {
  const { default: Turndown } = await import('turndown');
  const t = new Turndown({ headingStyle: 'atx', bulletListMarker: '-' });
  t.remove(['script', 'style', 'noscript', 'title', 'head' as never]);
  return t.turndown(source);
}
async function html(bytes: Uint8Array, name: string): Promise<Read> {
  const source = utf8(bytes);
  return { kind: 'web', title: /<title[^>]*>([^<]+)<\/title>/i.exec(source)?.[1]?.trim() ?? stem(name), text: await toMarkdown(source) };
}

async function word(bytes: Uint8Array, name: string): Promise<Read> {
  const { default: mammoth } = await import('mammoth');
  const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
  const text = await toMarkdown(value.replace(/<img[^>]*>/g, ''));
  return { kind: 'document', title: /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? stem(name), text };
}

const MAX_UNZIPPED = 50_000_000;
async function slides(bytes: Uint8Array, name: string): Promise<Read> {
  const { unzipSync } = await import('fflate');
  let total = 0;
  const files = unzipSync(bytes, { filter: (f) => {
    if (!/^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(f.name)) return false;
    total += f.originalSize;
    if (total > MAX_UNZIPPED) throw new Error('it unpacks to more than 50 MB of text');
    return true;
  } });
  const plain = (xml: Uint8Array | undefined) => (xml ? utf8(xml) : '').split('</a:p>')
    .map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join('')).map((s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim()).filter(Boolean).join('\n');
  const numbers = Object.keys(files).flatMap((f) => /slides\/slide(\d+)/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => a - b);
  const text = numbers.map((n) => {
    const notes = plain(files[`ppt/notesSlides/notesSlide${n}.xml`]);
    return `## Slide ${n}\n\n${plain(files[`ppt/slides/slide${n}.xml`])}${notes ? `\n\nNotes: ${notes}` : ''}`;
  }).join('\n\n');
  return { kind: 'document', title: stem(name), text: numbers.length ? text : '' };
}

async function pdf(bytes: Uint8Array, name: string): Promise<Read> {
  const { extractText } = await import('unpdf');
  const { text } = await extractText(bytes.slice(), { mergePages: false });
  const pages = text as string[];
  return { kind: 'document', title: stem(name), text: pages.some((p) => p.trim()) ? pages.map((p, i) => `## Page ${i + 1}\n\n${p.trim()}`).join('\n\n') : '' };
}
