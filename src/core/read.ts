/**
 * Files into something a brain can be fed: plain text or light markdown, plus what the file itself says about who and
 * when, and the files that are inside it. The bytes decide the reader where they can, since names lie, and the ending
 * where they cannot. A file nobody can read is no error: it is kept, found by its name, and says why it has no text.
 */
import { basename, extname } from 'node:path';
import { Cause, Effect, Exit, Result } from 'effect';
import { gunzipSync } from 'fflate';
import type { Address } from 'postal-mime';
import { MAX_SOURCE_CHARS, type DatedBy, type FeedInput } from '../types.js';
import { mailKey } from './feed.js';
import { oneLine, sha } from '../rules/text.js';
import { dateAtTop, dateInName, momentIn, momentOf, soFar } from '../rules/dates.js';
import { kindByBytes, messages, pixels, rtf, textOf, tnef, unescapeXml, Unreadable, unreadable, untar, unzip, xmlText, type Inside } from '../rules/formats.js';
import { now } from './now.js';
import { oldSlides, oleKind, savedAt, workbook } from './sheets.js';

type Read = Omit<FeedInput, 'key'> & {
  key?: string;
  /** Files inside this one, to be fed on their own. */
  inside?: Inside[];
  /** Why there is no text, in a sentence for people. */
  unread?: string;
};
export type ReadFile = Read & { key: string; datedBy?: DatedBy; inside: Inside[]; type: string; /** The ending it should have had. */ ending: string };
type Reader = (bytes: Uint8Array, name: string) => Effect.Effect<Read, Unreadable>;

/** A library, loaded with the first file that needs it. */
const library = <T>(work: () => Promise<T>): Effect.Effect<T, Unreadable> => Effect.tryPromise({ try: work, catch: unreadable });
/** Pure work on bytes that may say anything. */
const attempt = <T>(work: () => T): Effect.Effect<T, Unreadable> => Effect.try({ try: work, catch: unreadable });
const unpacked = (bytes: Uint8Array, wanted?: (name: string) => boolean) => Effect.fromResult(unzip(bytes, wanted));

const stem = (name: string) => basename(name, extname(name)).replace(/^\d+[-_ ]+/, '').replace(/[-_]+/g, ' ').trim() || basename(name) || 'File';
const utf8 = (bytes: Uint8Array) => (textOf(bytes) ?? new TextDecoder().decode(bytes)).replace(/^\uFEFF/, '');

/** What needs eyes or ears. A document parser may have them. */
const SEEN = new Set(['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.tif', '.tiff', '.heic', '.svg', '.wav', '.mp3', '.m4a', '.mp4', '.mov', '.ogg', '.flac']);
export const NEEDS_PARSER = 'Its text can only be read by a document parser (Docling), and none has read it yet.';
/** Old formats that only the simple readers here know. A document parser does not take them. */
const NEWER: Record<string, string> = { '.doc': '.docx', '.rtf': '.docx', '.xls': '.xlsx', '.ppt': '.pptx' };
const TYPES: Record<string, string> = {
  '.eml': 'message/rfc822', '.msg': 'application/vnd.ms-outlook', '.mbox': 'application/mbox', '.ics': 'text/calendar', '.vcf': 'text/vcard', '.md': 'text/markdown', '.markdown': 'text/markdown', '.txt': 'text/plain', '.csv': 'text/csv', '.tsv': 'text/tab-separated-values',
  '.html': 'text/html', '.htm': 'text/html', '.json': 'application/json', '.xml': 'application/xml', '.rtf': 'application/rtf', '.pdf': 'application/pdf', '.doc': 'application/msword', '.xls': 'application/vnd.ms-excel', '.ppt': 'application/vnd.ms-powerpoint',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text', '.ods': 'application/vnd.oasis.opendocument.spreadsheet', '.odp': 'application/vnd.oasis.opendocument.presentation', '.zip': 'application/zip', '.gz': 'application/gzip', '.epub': 'application/epub+zip',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.tiff': 'image/tiff', '.tif': 'image/tiff', '.heic': 'image/heic', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'video/mp4',
};

/** The ending that says how to read a file. */
const endingOf = Effect.fn('read.endingOf')(function* (name: string, bytes: Uint8Array) {
  const said = extname(name).toLowerCase();
  const found = kindByBytes(bytes);
  if (found === 'ole') { const kind = yield* oleKind(bytes); return kind === 'ole' ? said : kind; }
  if (found === 'zip') {
    if (/^\.(?:docx|docm|dotx|pptx|pptm|ppsx|xlsx|xlsm|xltx|xlsb|odt|ods|odp|epub|numbers)$/.test(said)) {
      const all: string[] = [];
      yield* unpacked(bytes, (n) => { all.push(n); return false; });
      return all.some((n) => /^(?:\[Content_Types\]\.xml|mimetype|content\.xml|META-INF\/|(?:word|ppt|xl)\/)/i.test(n) || /^Index(?:\/|\.zip$)/.test(n)) ? said : '.zip';
    }
    const names = Object.keys(yield* unpacked(bytes, (n) => /^(?:word\/document\.xml|ppt\/presentation\.xml|xl\/workbook\.(?:xml|bin)|mimetype)$/.test(n)));
    return names.includes('word/document.xml') ? '.docx' : names.includes('ppt/presentation.xml') ? '.pptx' : names.some((n) => n.startsWith('xl/')) ? '.xlsx' : '.zip';
  }
  if (found && found !== said && !(found === '.jpg' && said === '.jpeg') && !(found === '.tiff' && said === '.tif') && !(found === '.gz' && said === '.tgz') && !(found === '.mp4' && said === '.mov')) return found;
  if (READERS[said] || SEEN.has(said)) {
    // Many a ".doc" or ".xls" from a web system is a page or a table in text.
    if (!found && /^\.(?:doc|docx|xls|xlsx)$/.test(said)) {
      const text = textOf(bytes);
      if (text !== null && /<(?:html|table|body)\b/i.test(text.slice(0, 5000))) return said.startsWith('.doc') ? '.html' : said;
      if (text !== null && said.startsWith('.doc')) return '.txt';
    }
    return said;
  }
  // No ending, or one nobody knows. A mail says so in its first lines.
  const text = textOf(bytes.subarray(0, 4000));
  if (text !== null && /^(?:From|To|Subject|Date|Received|Return-Path|MIME-Version|Message-ID|Delivered-To): /im.test(text.split(/\r?\n\r?\n/)[0]!) && /^(?:From|Received): /im.test(text) && /^(?:Subject|Date|Message-ID): /im.test(text)) return '.eml';
  if (text !== null && /^\s*(?:<!doctype html|<html)\b/i.test(text)) return '.html';
  return said || (text === null ? '' : '.txt');
});

/** A phone calls every picture "image.jpg". */
function apart(files: Inside[]): Inside[] {
  const taken = new Set<string>();
  return files.map((f) => {
    let name = f.name;
    for (let n = 2; taken.has(name); n++) name = `${f.name.slice(0, f.name.length - extname(f.name).length)} (${n})${extname(f.name)}`;
    taken.add(name);
    return { ...f, name };
  });
}

/** Never fails for what is in a file. `key` falls back to the name with its folders, so the same file fed twice from the same place is one source, and two called "notes.md" are two. */
export const readFileAs = Effect.fn('read.readFileAs')(function* (name: string, bytes: Uint8Array) {
  const plain: Read = { kind: 'document', title: stem(name), text: '' };
  let ending = extname(name).toLowerCase();
  const reading = Effect.gen(function* () {
    ending = yield* endingOf(name, bytes);
    const reader = READERS[ending];
    if (reader) return yield* reader(bytes, name);
    if (SEEN.has(ending)) return { ...plain, title: basename(name), unread: NEEDS_PARSER };
    const text = textOf(bytes);
    return text === null ? { ...plain, title: basename(name), unread: `Nothing here can read ${ending ? `"${ending}" files` : 'this kind of file'}.` } : { ...plain, title: basename(name), text };
  });
  let read: Read = bytes.length ? Result.match(yield* safely(reading), {
    onSuccess: (r) => r, onFailure: (why) => ({ ...plain, unread: `It could not be read: ${why.slice(0, 300)}.`.replace(/\.\.$/, '.') }),
  }) : { ...plain, unread: 'The file is empty.' };
  if (!read.text.trim()) {
    const why = read.unread ?? (ending === '.pdf' ? NEEDS_PARSER : 'It holds no text.');
    read = { ...read, text: '', unread: bytes.length && NEWER[ending] ? `${why} If you can open it, save it as ${NEWER[ending]} or PDF and feed that.` : why };
  } else if (read.text.length > MAX_SOURCE_CHARS) read = { ...read, text: '', unread: `It holds more than ${MAX_SOURCE_CHARS / 1e6} million characters.` };
  const file: ReadFile = { ...read, ...(yield* dating(read, name, bytes, ending)), key: read.key ?? `file:${name.replace(/^(?:\.?\/)+/, '')}`, inside: apart(read.inside ?? []), type: TYPES[ending] ?? 'application/octet-stream', ending };
  return file;
});
/** Whatever a file does to the library that reads it: strangers make files that break them, and the rest of a mailbox still has to come in. */
const safely = <A>(work: Effect.Effect<A, Unreadable>): Effect.Effect<Result.Result<A, string>> => Effect.flatMap(Effect.exit(work), (exit) => {
  if (Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)) return Effect.interrupt;
  const read: Result.Result<A, string> = Exit.isSuccess(exit) ? Result.succeed(exit.value) : Result.fail(unreadable(Cause.squash(exit.cause)).message);
  return Effect.succeed(read);
});

/** A mail or a meeting says when it was. Of any other file the text is asked first, then its name, then the program that saved it. */
const dating = Effect.fn('read.dating')(function* (read: Read, name: string, bytes: Uint8Array, ending: string) {
  const today = yield* now;
  const dated = (at: Date, datedBy: DatedBy): Dated => ({ at, datedBy });
  const [given, none]: Dated[] = [{ datedBy: 'given' }, {}];
  if (read.at) return given;
  if (read.kind === 'email') return none;
  // A day alone in a line of a sheet is a value, not when it was written.
  const text = SHEET.test(ending) ? null : dateAtTop(read.text, today);
  if (text) return dated(text, 'text');
  const named = dateInName(basename(name), today);
  if (named) return dated(named, 'name');
  const saved = Result.getOrNull(yield* safely(savedAt(bytes, ending)));
  return saved && soFar(saved, today) ? dated(saved, 'file') : none;
});
interface Dated { at?: Date; datedBy?: DatedBy }
const SHEET = /^\.(?:xls\w?|xlt\w|ods|csv|tsv|numbers)$/;

interface Someone { name?: string | undefined; address?: string | undefined }
/** An address line may hold groups of people. */
const everyone = (line: Address[] = []): Someone[] => line.flatMap((a) => a.group ?? [a]);
const person = (a: Someone): string => (a.name && a.address ? `${a.name} <${a.address}>` : a.address || a.name || '');

/** Signatures of mail programs. */
const TRIFLE = /\.(?:p7s|asc|sig)$|^(?:smime|pgp)/i;
/** A picture in the text of a mail that is too small to say anything: a logo, an icon, the dot that counts who read it. By its size on the screen: a screenshot of a table takes few bytes. */
const isLogo = (b: Uint8Array): boolean => { const [w, h] = pixels(b) ?? [1000, 1000]; return w * h < 40_000 || w < 64 || h < 48; };
/** Pictures some programs write into the page itself. */
const drawnIn = (page: string | undefined): Inside[] => [...(page ?? '').matchAll(/<img\b[^>]*?\bsrc=["']data:image\/([a-z]+)[^,"']*;base64,([^"']+)["']/gi)]
  .map((m, i) => ({ name: `picture ${i + 1}.${m[1]!.toLowerCase().replace('jpeg', 'jpg')}`, bytes: new Uint8Array(Buffer.from(m[2]!, 'base64')) })).filter((f) => !isLogo(f.bytes));
const ids = (line: string | undefined): string[] => [...(line ?? '').matchAll(/<([^<>\s]+)>/g)].map((m) => m[1]!);
/** A message without an id is told from others the way an agent does it: by who wrote it, when, and about what. */
const mailKeyOf = (id: string | undefined, from: Someone | undefined, at: Date | undefined, title: string, text: string): string =>
  mailKey(id?.trim() || [from?.address || from?.name || 'unknown', at?.toISOString() ?? sha(text).slice(0, 16), title].join('|').slice(0, 480));
const dated = (s: string | undefined): Date | undefined => { const t = Date.parse(s ?? ''); return Number.isNaN(t) ? undefined : momentOf(t); };

const email: Reader = Effect.fn('read.email')(function* (bytes, name) {
  const { default: PostalMime } = yield* library(() => import('postal-mime'));
  const m = yield* library(() => PostalMime.parse(bytes, { attachmentEncoding: 'arraybuffer' }));
  const [to, cc] = [m.to, m.cc].map((l) => everyone(l).map(person).filter(Boolean)) as [string[], string[]];
  const at = dated(m.date);
  const title = m.subject?.trim() || stem(name);
  let text = m.text?.trim() || (m.html ? yield* toMarkdown(m.html) : '');
  const inside = m.attachments.flatMap((a, i): Inside[] => {
    const file = new Uint8Array(a.content as ArrayBuffer);
    const picture = a.mimeType.startsWith('image/');
    if (TRIFLE.test(a.filename ?? '') || /pkcs7-signature|pgp-signature/.test(a.mimeType) || (picture && (a.related || a.disposition === 'inline' || !a.filename) && isLogo(file))) return [];
    return [{ name: a.filename?.trim() || `${a.mimeType === 'message/rfc822' ? 'message' : picture ? 'picture' : 'attachment'} ${i + 1}${ENDINGS[a.mimeType] ?? ''}`, bytes: file }];
  });
  inside.push(...drawnIn(m.html));
  // Outlook to others: the files, and sometimes the text itself, are packed into one.
  const packed = inside.find((f) => kindByBytes(f.bytes) === '.tnef');
  if (packed) { const t = tnef(packed.bytes); text ||= t.text.trim(); inside.splice(inside.indexOf(packed), 1, ...t.files); }
  if (!text && inside.length) text = `(No text of its own. With it came: ${inside.map((f) => f.name).join(', ')})`;
  const from = m.from ? everyone([m.from])[0] : undefined;
  return {
    key: mailKeyOf(m.messageId, from, at, title, text), kind: 'email', title, text, ...(from && person(from) ? { author: person(from) } : {}), to, cc, inside, ...(at ? { at } : {}),
    thread: [...ids(m.references), ...ids(m.inReplyTo)],
  };
});
const ENDINGS: Record<string, string> = { ...Object.fromEntries(Object.entries(TYPES).map(([ending, type]) => [type, ending])), 'image/jpeg': '.jpg', 'text/html': '.html', 'image/tiff': '.tiff', 'text/markdown': '.md' };

const outlook: Reader = Effect.fn('read.outlook')(function* (bytes, name) {
  // The package is CommonJS, so its class lands one level deeper when imported from a module.
  const { default: { default: MsgReader } } = yield* library(() => import('@kenjiuno/msgreader'));
  const reader = new MsgReader(new Uint8Array(bytes).buffer);
  const m = reader.getFileData();
  const sender = { name: m.senderName, address: m.senderSmtpAddress ?? m.senderEmail };
  const at = dated(m.messageDeliveryTime ?? m.clientSubmitTime);
  const title = m.subject?.trim() || stem(name);
  const line = (type: string | undefined) => (m.recipients ?? []).filter((r) => (r.recipType ?? 'to') === type).map((r) => person({ name: r.name, address: r.smtpAddress ?? r.email })).filter(Boolean);
  const inside = (m.attachments ?? []).flatMap((a, i): Inside[] => {
    const file = reader.getAttachment(a);
    const called = a.fileName ?? file.fileName ?? a.name ?? `attachment ${i + 1}`;
    if (TRIFLE.test(called) || (a.attachmentHidden && isLogo(Uint8Array.from(file.content)))) return [];
    return [{ name: a.innerMsgContent && !called.endsWith('.msg') ? `${called}.msg` : called, bytes: Uint8Array.from(file.content) }];
  });
  const text = m.body?.trim() || (inside.length ? `(No text of its own. With it came: ${inside.map((f) => f.name).join(', ')})` : '');
  const header = (label: string) => new RegExp(`^${label}:[ \\t]*((?:.*(?:\\r?\\n[ \\t]+.*)*))`, 'im').exec(m.headers ?? '')?.[1];
  return {
    key: mailKeyOf(m.messageId, sender, at, title, text), kind: 'email', title, text, ...(person(sender) ? { author: person(sender) } : {}), to: line('to'), cc: line('cc'), inside, ...(at ? { at } : {}),
    thread: [...ids(header('References')), ...ids(header('In-Reply-To'))],
  };
});

const mailbox: Reader = Effect.fn('read.mailbox')(function* (bytes, name) {
  const all = messages(bytes);
  if (!all.length) return yield* email(bytes, name);
  return { kind: 'document', title: stem(name), text: `A mailbox with ${all.length} messages.`, inside: all.map((b, i) => ({ name: `message ${i + 1}.eml`, bytes: b })) };
});
const winmail: Reader = Effect.fn('read.winmail')((bytes, name) => Effect.sync(() => {
  const t = tnef(bytes);
  return { kind: 'document', title: stem(name), text: t.text, inside: t.files };
}));
/** A page saved with its pictures is packed like a mail. */
const page: Reader = Effect.fn('read.page')(function* (bytes, name) {
  const { default: PostalMime } = yield* library(() => import('postal-mime'));
  const m = yield* library(() => PostalMime.parse(bytes));
  return { kind: 'web', title: m.subject?.trim() || stem(name), text: m.html ? yield* toMarkdown(m.html) : m.text ?? '' };
});

/** One value of a calendar or address card, unfolded and unescaped. */
const fields = (text: string) => text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/).flatMap((l) => {
  const m = /^(?:[\w-]+\.)?([\w-]+)((?:;(?:"[^"]*"|[^:"])*)?):(.*)$/.exec(l);
  return m ? [{ name: m[1]!.toUpperCase(), with: m[2]!, value: m[3]!.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim() }] : [];
});
const invitation: Reader = Effect.fn('read.invitation')(function* (bytes, name) {
  const today = yield* now;
  const events = utf8(bytes).split(/^BEGIN:VEVENT\s*$/m).slice(1).map((e) => fields(e.split(/^END:VEVENT/m)[0]!.replace(/^BEGIN:VALARM[\s\S]*?^END:VALARM\s*$/gm, '')));
  const who = (f: { with: string; value: string }) => person({ name: /CN="?([^";:]+)/i.exec(f.with)?.[1], address: f.value.replace(/^mailto:/i, '') });
  const when = (v: string | undefined) => v?.replace(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z?))?$/, (_, y, m, d, h, min, _s, z) => `${y}-${m}-${d}${h ? ` ${h}:${min}${z ? ' UTC' : ''}` : ''}`);
  const one = (e: ReturnType<typeof fields>, n: string) => e.find((f) => f.name === n)?.value;
  const people = [...new Set(events.flat().filter((f) => f.name === 'ORGANIZER' || f.name === 'ATTENDEE').map(who))].slice(0, 500);
  const [only] = events;
  const start = dated(when(only && one(only, 'DTSTART'))?.slice(0, 10));
  // Written when it was last changed. A calendar that is saved as a file may put the day of saving there: then it is from the day it was held.
  const changed = when(only && (one(only, 'LAST-MODIFIED') ?? one(only, 'DTSTAMP')))?.replace(' UTC', 'Z').replace(' ', 'T');
  const written = [changed && !Number.isNaN(Date.parse(changed)) ? momentOf(changed) : undefined, start].filter((d) => d !== undefined).sort((a, b) => a.getTime() - b.getTime())[0];
  const uid = only && events.length === 1 ? one(only, 'UID') : undefined;
  return {
    kind: 'meeting', title: (events.length === 1 && one(events[0]!, 'SUMMARY')) || stem(name), people, ...(written && written < today ? { at: written } : {}),
    // The same meeting, moved or called off, is a new version of it and not a second meeting.
    ...(uid ? { key: `event:${sha([uid, one(only!, 'RECURRENCE-ID') ?? ''].join('|')).slice(0, 32)}` } : {}),
    text: events.map((e) => [`# ${one(e, 'SUMMARY') ?? 'Event'}${one(e, 'STATUS') === 'CANCELLED' ? ' (cancelled)' : ''}`, `When: ${when(one(e, 'DTSTART')) ?? 'not given'}${one(e, 'DTEND') ? ` to ${when(one(e, 'DTEND'))}` : ''}`,
      ...(one(e, 'LOCATION') ? [`Where: ${one(e, 'LOCATION')}`] : []), ...e.filter((f) => f.name === 'ORGANIZER').map((f) => `Organiser: ${who(f)}`), ...(e.some((f) => f.name === 'ATTENDEE') ? [`Invited: ${e.filter((f) => f.name === 'ATTENDEE').map(who).join('; ')}`] : []),
      ...(one(e, 'DESCRIPTION') ? ['', one(e, 'DESCRIPTION')!] : [])].join('\n')).join('\n\n'),
  };
});
const cards: Reader = Effect.fn('read.cards')((bytes, name) => Effect.sync(() => {
  const SAID: Record<string, string> = { ORG: 'Organisation', TITLE: 'Job', ROLE: 'Role', EMAIL: 'Email', TEL: 'Phone', ADR: 'Address', URL: 'Web', NOTE: 'Note' };
  const all = utf8(bytes).split(/^BEGIN:VCARD\s*$/im).slice(1).map((c) => {
    const f = fields(c);
    return [`# ${f.find((x) => x.name === 'FN')?.value ?? 'Contact'}`, ...f.filter((x) => SAID[x.name] && x.value.replace(/;/g, '')).map((x) => `${SAID[x.name]}: ${x.value.split(';').filter(Boolean).join(', ')}`)].join('\n');
  });
  return { kind: 'document', title: stem(name), text: all.join('\n\n') };
}));

const at = (date: string | undefined): { at?: Date } => { const said = date ? momentIn(date) : null; return said ? { at: said } : {}; };

/** Subtitles, one paragraph per turn. Lines by the same speaker in a row are joined. */
const transcript: Reader = Effect.fn('read.transcript')((bytes, name) => Effect.sync(() => {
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
    people: [...new Set(turns.map((t) => t.who).filter(Boolean))], ...at(notes.date),
  };
}));

const markdown: Reader = Effect.fn('read.markdown')((bytes, name) => Effect.sync(() => {
  const text = utf8(bytes);
  const field = (label: string) => new RegExp(`^${label}:[ \\t]*(.+)$`, 'im').exec(text.slice(0, 1500))?.[1]?.trim();
  const title = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? stem(name);
  const author = field('author');
  const date = field('date') ?? /\b(\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}|\d{4}-\d{2}-\d{2})\b/.exec(title)?.[1];
  return { kind: 'document', title, text, ...(author ? { author } : {}), ...at(date) };
}));

const toMarkdown = Effect.fn('read.toMarkdown')(function* (source: string) {
  const { default: Turndown } = yield* library(() => import('turndown'));
  const t = new Turndown({ headingStyle: 'atx', bulletListMarker: '-' });
  t.remove(['script', 'style', 'noscript', 'title', 'head']);
  // Where a picture stood is worth a word. Its bytes, or an address that tells the sender it was opened, are not.
  t.addRule('picture', { filter: 'img', replacement: (_, node) => { const alt = (node as unknown as { getAttribute(n: string): string | null }).getAttribute('alt')?.trim(); return alt ? `[Picture: ${alt}]` : ''; } });
  // Mail uses tables for data and to lay out a page. A row of short cells is data, and stays one line.
  t.addRule('cell', { filter: ['td', 'th'], replacement: (content) => `${content.trim()}${CELL}` });
  t.addRule('row', { filter: 'tr', replacement: (content) => {
    const cells = content.split(CELL).slice(0, -1).map((c) => c.trim());
    const said = cells.filter(Boolean);
    if (cells.length > 1 && said.length && cells.every((c) => c.length <= 300 && !/^>/m.test(c))) return `\n${cells.map((c) => c.replace(/\s*\n\s*/g, ' ')).join(' | ').trim()}\n`;
    return said.length ? `\n\n${said.join('\n\n')}\n\n` : '';
  } });
  t.addRule('rows', { filter: ['thead', 'tbody', 'tfoot'], replacement: (content) => `\n${content.replace(/^\n+|\n+$/g, '')}\n` });
  return t.turndown(source.replaceAll(CELL, ''));
});
const CELL = '\u0001';
const html: Reader = Effect.fn('read.html')(function* (bytes, name) {
  const source = utf8(bytes);
  return { kind: 'web', title: /<title[^>]*>([^<]+)<\/title>/i.exec(source)?.[1]?.trim() ?? stem(name), text: yield* toMarkdown(source) };
});

const rich: Reader = Effect.fn('read.rich')((bytes, name) => Effect.sync(() => ({ kind: 'document', title: stem(name), text: rtf(bytes) })));
const oldWord: Reader = Effect.fn('read.oldWord')(function* (bytes, name) {
  const { default: WordExtractor } = yield* library(() => import('word-extractor'));
  const doc = yield* library(() => new WordExtractor().extract(Buffer.from(bytes)));
  return { kind: 'document', title: stem(name), text: [doc.getBody(), doc.getFootnotes(), doc.getEndnotes()].map((t) => t.trim()).filter(Boolean).join('\n\n').replace(/\t+\n/g, '\n') };
});
const oldPowerpoint: Reader = Effect.fn('read.oldPowerpoint')(function* (bytes, name) { return { kind: 'document', title: stem(name), text: yield* oldSlides(bytes) }; });
const sheets: Reader = Effect.fn('read.sheets')(function* (bytes, name) { return { kind: 'document', title: stem(name), text: yield* workbook(bytes) }; });
/** Writing and slides of LibreOffice and others. */
const open: Reader = Effect.fn('read.open')(function* (bytes, name) {
  const xml = utf8((yield* unpacked(bytes, (n) => n === 'content.xml'))['content.xml'] ?? new Uint8Array());
  const text = xmlText(xml.replace(/<text:h\b[^>]*text:outline-level="(\d)"[^>]*>/g, (_, n: string) => `\n${'#'.repeat(Number(n))} `).replace(/<table:table-cell\b[^>]*>/g, ' | ').replace(/<\/text:p>(?=<\/table:table-cell>)/g, ''), /<\/(?:text:p|text:h|table:table-row)>|<draw:page\b[^>]*>/g);
  return { kind: 'document', title: stem(name), text: text.replace(/\n(?=#|[^\n])/g, '\n\n').replace(/\n{3,}/g, '\n\n') };
});
const book: Reader = Effect.fn('read.book')(function* (bytes, name) {
  const files = yield* unpacked(bytes, (n) => /\.(?:opf|x?html?)$/i.test(n));
  const [path, opf] = Object.entries(files).find(([n]) => n.endsWith('.opf')) ?? ['', new Uint8Array()];
  const plan = utf8(opf);
  const at = new Map([...plan.matchAll(/<item\b[^>]*>/g)].map((m) => [/\bid="([^"]+)"/.exec(m[0])?.[1], /\bhref="([^"]+)"/.exec(m[0])?.[1]]));
  const order = [...plan.matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)].flatMap((m) => { const href = at.get(m[1]); return href ? [`${path.replace(/[^/]*$/, '')}${decodeURIComponent(href)}`] : []; });
  const chapters = (order.length ? order : Object.keys(files).filter((n) => !n.endsWith('.opf')).sort()).flatMap((n) => (files[n] ? [utf8(files[n])] : []));
  const title = /<dc:title[^>]*>([^<]+)</.exec(plan)?.[1];
  const author = /<dc:creator[^>]*>([^<]+)</.exec(plan)?.[1];
  return { kind: 'document', title: title ? unescapeXml(title) : stem(name), text: (yield* Effect.forEach(chapters, (c) => toMarkdown(c), { concurrency: 1 })).join('\n\n'), ...(author ? { author: unescapeXml(author).slice(0, 300) } : {}) };
});

/** What computers leave in archives for themselves. */
const LITTER = /(?:^|\/)(?:__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$|~\$|\._)/i;
const MOST_INSIDE = 5_000;
const archive: Reader = Effect.fn('read.archive')(function* (bytes, name) {
  const kind = kindByBytes(bytes);
  let inside: Inside[];
  if (kind === 'zip') inside = Object.entries(yield* unpacked(bytes)).map(([n, b]) => ({ name: n, bytes: b }));
  else if (kind === '.gz') {
    const one = yield* attempt(() => gunzipSync(bytes));
    inside = kindByBytes(one) === '.tar' ? untar(one) : [{ name: basename(name).replace(/\.gz$/i, ''), bytes: one }];
  } else inside = untar(bytes);
  inside = inside.filter((f) => !LITTER.test(f.name));
  if (inside.length > MOST_INSIDE) return yield* new Unreadable({ message: `it holds more than ${MOST_INSIDE} files` });
  return { kind: 'document', title: basename(name), text: inside.length ? `An archive with ${inside.length} ${inside.length === 1 ? 'file' : 'files'}:\n\n${inside.map((f) => `- ${f.name}`).join('\n')}` : '', inside };
});

const word: Reader = Effect.fn('read.word')(function* (bytes, name) {
  const { default: mammoth } = yield* library(() => import('mammoth'));
  const { value } = yield* library(() => mammoth.convertToHtml({ buffer: Buffer.from(bytes) }));
  const text = yield* toMarkdown(value.replace(/<img[^>]*>/g, ''));
  // A letterhead says whose paper it is, and a comment what someone thought of it.
  const around = yield* unpacked(bytes, (n) => /^word\/(?:header\d*|footer\d*|comments)\.xml$/.test(n));
  const words = (xml: string) => oneLine(unescapeXml([...xml.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>|<\/w:p>/g)].map((m) => m[1] ?? ' ').join('')), 2000);
  const onEvery = new Set(Object.entries(around).filter(([n]) => !n.endsWith('comments.xml')).map(([, xml]) => words(utf8(xml))).filter((w) => /\p{L}{3}/u.test(w)));
  const comments = utf8(around['word/comments.xml'] ?? new Uint8Array()).split(/(?=<w:comment )/).flatMap((c) => {
    const said = words(c);
    return said ? `Comment by ${unescapeXml(/w:author="([^"]*)"/.exec(c)?.[1] ?? '') || 'someone'}: ${said}` : [];
  });
  return { kind: 'document', title: /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? stem(name), text: [text, ...[...onEvery].map((w) => `On every page: ${w}`), ...comments].filter(Boolean).join('\n\n') };
});

const slides: Reader = Effect.fn('read.slides')(function* (bytes, name) {
  const files = yield* unpacked(bytes, (n) => /^ppt\/(?:slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(n));
  const plain = (xml: Uint8Array | undefined) => (xml ? utf8(xml) : '').split('</a:p>').map((p) => unescapeXml([...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join('')).trim()).filter(Boolean).join('\n');
  const numbers = Object.keys(files).flatMap((f) => /slides\/slide(\d+)/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => a - b);
  const text = numbers.map((n) => {
    const notes = plain(files[`ppt/notesSlides/notesSlide${n}.xml`]);
    return `## Slide ${n}\n\n${plain(files[`ppt/slides/slide${n}.xml`])}${notes ? `\n\nNotes: ${notes}` : ''}`;
  }).join('\n\n');
  return { kind: 'document', title: stem(name), text: numbers.length ? text : '' };
});

const pdf: Reader = Effect.fn('read.pdf')(function* (bytes, name) {
  const { extractText } = yield* library(() => import('unpdf'));
  const { text } = yield* library(() => extractText(new Uint8Array(bytes), { mergePages: false }));
  const pages = text;
  return { kind: 'document', title: stem(name), text: pages.some((p) => p.trim()) ? pages.map((p, i) => `## Page ${i + 1}\n\n${p.trim()}`).join('\n\n') : '' };
});

/** By the ending a file should have. */
const READERS: Record<string, Reader> = {
  '.eml': email, '.msg': outlook, '.mbox': mailbox, '.tnef': winmail, '.mht': page, '.mhtml': page, '.ics': invitation, '.vcf': cards,
  '.vtt': transcript, '.srt': transcript, '.md': markdown, '.markdown': markdown, '.txt': markdown,
  '.html': html, '.htm': html, '.xhtml': html, '.docx': word, '.docm': word, '.dotx': word, '.doc': oldWord, '.rtf': rich, '.odt': open, '.odp': open, '.epub': book,
  '.pptx': slides, '.pptm': slides, '.ppsx': slides, '.ppt': oldPowerpoint, '.pdf': pdf,
  '.xlsx': sheets, '.xlsm': sheets, '.xltx': sheets, '.xlsb': sheets, '.xls': sheets, '.ods': sheets, '.csv': sheets, '.tsv': sheets, '.numbers': sheets,
  '.zip': archive, '.tar': archive, '.tgz': archive, '.gz': archive,
};
