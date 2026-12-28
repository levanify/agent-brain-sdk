/**
 * Gets the test data that is not ours, always the same version, and puts it where the benchmarks look for it.
 *   tsx evals/pull.ts                                    what there is
 *   tsx evals/pull.ts <name> [folder]                    one of them, into evals/data unless another folder is given
 *   tsx evals/pull.ts enron [folder] <address> <many>    another mailbox of the Enron mail, or more of one
 * What is there already and right is not fetched again. None of it goes into git: see evals/README.md.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { getHeapStatistics } from 'node:v8';
import { asyncBufferFromFile, parquetMetadataAsync, parquetReadObjects } from 'hyparquet';

interface Remote { from: string; to: string; sha256: string }
const face = (set: string, version: string, path: string, to: string, sha256: string): Remote => ({ from: `https://huggingface.co/datasets/${set}/resolve/${version}/${path}`, to, sha256 });
const hashOf = async (path: string) => { const h = createHash('sha256'); await pipeline(createReadStream(path), h); return h.digest('hex'); };
const there = (path: string) => stat(path).then(() => true, () => false);
const mb = (n: number) => `${Math.round(n / 1e5) / 10} MB`;

async function fetchAll(folder: string, files: Remote[]): Promise<void> {
  for (const { from, to, sha256 } of files) {
    const path = join(folder, to);
    if (await there(path) && await hashOf(path) === sha256) { console.log(`${to}: already here`); continue; }
    await mkdir(dirname(path), { recursive: true });
    const r = await fetch(from).catch(() => { throw new Error(`${from} cannot be reached. Behind a proxy, set NODE_USE_ENV_PROXY=1.`); });
    if (!r.ok || !r.body) throw new Error(`${from} answered ${r.status}.`);
    // Under another name until it is whole, so a download that broke off is not taken for the file.
    await pipeline(Readable.fromWeb(r.body as never), createWriteStream(`${path}.part`));
    const got = await hashOf(`${path}.part`);
    if (got !== sha256) throw new Error(`${from} is not the file we tested with: its sha256 is ${got}, not ${sha256}.`);
    await rename(`${path}.part`, path);
    console.log(`${to}: ${mb((await stat(path)).size)}`);
  }
}

/** One commit of a repository, without its history. */
async function clone(folder: string, repo: string, commit: string): Promise<void> {
  const git = (...args: string[]) => promisify(execFile)('git', ['-C', folder, ...args], { maxBuffer: 1e8 });
  if (await there(join(folder, '.git')) && (await git('rev-parse', 'HEAD').catch(() => ({ stdout: '' }))).stdout.trim() === commit) { console.log(`${repo}: already here`); return; }
  await mkdir(folder, { recursive: true });
  await git('init', '-q');
  await git('fetch', '-q', '--depth', '1', `https://github.com/${repo}`, commit);
  await git('checkout', '-q', commit);
  console.log(`${repo} at ${commit.slice(0, 7)}`);
}

/** The rows of a file, some thousands at a time: all of them at once do not fit in memory. */
async function* rowsOf<T>(path: string, columns?: string[]): AsyncGenerator<T> {
  const file = await asyncBufferFromFile(path);
  const metadata = await parquetMetadataAsync(file);
  let rowStart = 0;
  for (const group of metadata.row_groups) {
    const rowEnd = rowStart + Number(group.num_rows);
    yield* await parquetReadObjects({ file, metadata, ...(columns && { columns }), rowStart, rowEnd }) as T[];
    rowStart = rowEnd;
  }
}

async function writeLines(path: string, lines: AsyncIterable<unknown> | Iterable<unknown>): Promise<number> {
  let count = 0;
  await pipeline(async function* () { for await (const l of lines) { count++; yield `${JSON.stringify(l)}\n`; } }, createWriteStream(path));
  return count;
}

interface Row { message_id: string; subject: string; from: string; to: string[]; cc: string[]; bcc: string[]; date: Date; body: string }
interface Mail { ids: string[]; from: string; subject: string; date: string; body: string; to: string[]; cc: string[] }
interface Question { id: number; question: string; answer: string; message_ids: string[]; how_realistic: number; inbox_address: string; query_date: string }
const VINCE = 'vince.kaminski@enron.com';
/** What `pull enron` must give, whoever runs it and whenever. */
const VINCE_1000 = '2c359efe5f029c699523dcd567f51f0b50596c4d72de53d235ee3ce58f8429ae';
const ENRON = 'cfc06c758093d90993abce1a43668fb7357258a6';

async function enron(folder: string, who = VINCE, many = '1000'): Promise<void> {
  await fetchAll(folder, [
    face('corbt/enron-emails', ENRON, 'data/train-00000-of-00003.parquet', 'raw/0.parquet', '97165e587875e3e57715c14f63547fedbf664f748de1124122d4d2952c56a9fc'),
    face('corbt/enron-emails', ENRON, 'data/train-00001-of-00003.parquet', 'raw/1.parquet', 'c14be60e6c1be0c7a80d20dc8a6769d587988ba5260368868f7944d83a364e7a'),
    face('corbt/enron-emails', ENRON, 'data/train-00002-of-00003.parquet', 'raw/2.parquet', '79d1b6b9d73461289a84aecdbfbbf1a242fedb21c57a28b57ea07a2d171e1cf7'),
    face('corbt/enron_emails_sample_questions', 'abc84674cefc28ca4bf2cd3f0f0c9c860d690d70', 'data/train-00000-of-00001.parquet', 'raw/questions.parquet', '47acf38e35e681130f4b63c3394a81adc6033487719b1763bca331f6b762e5ed'),
  ]);
  // The same mail lies in the folders of everyone who got it, under another id each time. It is one mail here.
  const mails = new Map<string, Mail>();
  for (const n of [0, 1, 2]) {
    for await (const r of rowsOf<Row>(join(folder, `raw/${n}.parquet`), ['message_id', 'subject', 'from', 'to', 'cc', 'bcc', 'date', 'body'])) {
      if (![r.from, ...r.to, ...r.cc, ...r.bcc].includes(who)) continue;
      const date = r.date.toISOString();
      const key = createHash('md5').update(JSON.stringify([r.from, date, r.subject, r.body.slice(0, 200)])).digest('hex');
      const known = mails.get(key);
      if (known) known.ids.push(r.message_id);
      else mails.set(key, { ids: [r.message_id], from: r.from, subject: r.subject, date, body: r.body, to: r.to.filter(Boolean), cc: r.cc.filter(Boolean) });
    }
  }
  // A few have a date that cannot be right, like 1980.
  let kept = [...mails.values()].filter((m) => m.date > '1999' && m.date < '2003').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let questions: Question[] = [];
  for await (const q of rowsOf<Question>(join(folder, 'raw/questions.parquet'), ['id', 'question', 'answer', 'message_ids', 'how_realistic', 'inbox_address', 'query_date'])) if (q.how_realistic >= 0.7 && q.inbox_address === who) questions.push(q);
  const place = new Map(kept.flatMap((m, i) => m.ids.map((id) => [id, i] as const)));
  questions = questions.filter((q) => q.message_ids.every((i) => place.has(i)));
  // Start where the 200 mails with the most questions are.
  const at = questions.map((q) => Math.max(...q.message_ids.map((i) => place.get(i)!)));
  let [start, most] = [0, -1];
  for (let s = 0; s < Math.max(1, kept.length - 200); s += 20) { const n = at.filter((k) => k >= s && k < s + 200).length; if (n > most) [start, most] = [s, n]; }
  kept = kept.slice(start, start + Number(many));
  const inside = new Set(kept.flatMap((m) => m.ids));
  questions = questions.filter((q) => q.message_ids.every((i) => inside.has(i)));
  const name = `${who.split('@')[0]}-${many}`;
  await mkdir(join(folder, name), { recursive: true });
  await writeLines(join(folder, name, 'mails.jsonl'), kept);
  await writeFile(join(folder, name, 'questions.json'), JSON.stringify(questions, null, 1));
  const got = await hashOf(join(folder, name, 'mails.jsonl'));
  if (name === 'vince.kaminski-1000' && got !== VINCE_1000) throw new Error(`These are not the 1,000 mails we tested with: ${got}.`);
  console.log(`${name}: ${kept.length} mails, ${kept[0]?.date.slice(0, 10)} to ${kept.at(-1)?.date.slice(0, 10)}, ${questions.length} questions`);
}

const SETS: Record<string, { what: string; size: string; get: (folder: string, ...rest: string[]) => Promise<void> }> = {
  enron: { what: 'Real mail of one person at Enron, and questions about it.', size: '500 MB', get: enron },
  longmem: { what: 'Chats over months in which facts change', size: '15 MB', get: (folder) => fetchAll(folder, [face('xiaowu0162/longmemeval-cleaned', '98d7416c24c778c2fee6e6f3006e7a073259d48f', 'longmemeval_oracle.json', 'longmemeval_oracle.json', '821a2034d219ab45846873dd14c14f12cfe7776e73527a483f9dac095d38620c')]) },
  wix: { what: 'A help centre, and what customers ask it', size: '54 MB', get: (folder) => fetchAll(folder, [['wix_kb_corpus/wix_kb_corpus.jsonl', 'wix_kb_corpus.jsonl', '46b852c60b85fb1828e7c6118bb56ba796eba99120a6b69c6b984c06e1c5e1fe'], ['wixqa_expertwritten/test.jsonl', 'wixqa_expertwritten.jsonl', 'a1bb6888a8394f980bc88f0d09b873fcd283ff4c9782600bc203f8103c2f1bad'], ['wixqa_simulated/test.jsonl', 'wixqa_simulated.jsonl', '9a2b9f42c081467b3de5bd92511e770bca3cc7977f169526fd78dd3c985ac4a8']].map(([path, to, sha]) => face('Wix/WixQA', 'd662dc42479c14e202eccd832f8c4b66a035c4cc', path!, to!, sha!))) },
  scifact: { what: 'Scientific claims and the papers behind them, for search by meaning', size: '8 MB', get: (folder) => fetchAll(folder, [['corpus.jsonl', 'corpus.jsonl', 'f0d32db0d156b526d75921ed7a76f2cb912902631c87248c5c97c617bad0b60c'], ['queries.jsonl', 'queries.jsonl', '9db7df096f7414435d52bafcbacf814c30cea50eb565c1e8fa6d11440759bba8'], ['qrels/test.tsv', 'test.tsv', '0864bb985e0ca2367ba217977e72004d549054b2b06666ed9d4825ac7c21284c']].map(([path, to, sha]) => face('mteb/scifact', 'cf10ab6856b15b0e670ef8ae5dae4e266c12d035', path!, to!, sha!))) },
  group: { what: 'Work group chats in which plans change', size: '170 MB', get: (folder) => clone(folder, 'UCSB-NLP-Chang/GroupMemBench', '461f00c3e8a1a4a3a2ed5814b729014502c4702f') },
  gate: { what: 'Who may be told what, and what was deleted', size: '20 MB', get: (folder) => clone(folder, 'rzhub/GateMem', 'e580fe3cdc461a09daebe71a80874a67f62687f9') },
  orgmem: { what: 'Who decided what in one company', size: '20 MB', get: async (folder) => {
    await clone(folder, 'JackCGardner/OrgMemBench', 'f17fc92128c560de5c5db0bf982c33845dd98c58');
    // Its own loader makes the documents, so every system gets the same text.
    const load = 'import json,sys\nfrom orgmembench.corpus import load_corpus\nfor a in load_corpus(sys.argv[1]): print(json.dumps({k: getattr(a, k) for k in ("slot_id", "source_type", "text", "timestamp", "author")}))';
    for (const tier of ['small', 'medium']) {
      const { stdout } = await promisify(execFile)('python3', ['-c', load, tier], { cwd: folder, maxBuffer: 1e8 });
      await writeFile(join(folder, `${tier}.documents.jsonl`), stdout);
      await writeFile(join(folder, `${tier}.questions.jsonl`), await readFile(join(folder, `datasets/helix/${tier}/benchmark_v0.0.jsonl`)));
      console.log(`${tier}: ${stdout.trim().split('\n').length} documents`);
    }
  } },
  enterprise: { what: 'Half a million papers of one company', size: '1.4 GB', get: async (folder) => {
    const version = '69916e31c68aa5963c00248fd7f0bc12d04fd235';
    await fetchAll(folder, [
      face('onyx-dot-app/EnterpriseRAG-Bench', version, 'data/questions/test.parquet', 'raw/questions.parquet', 'e25066f4eff3843dd0f3df0d1348113471e072e75007ffe390a0aa83f2a80af2'),
      face('onyx-dot-app/EnterpriseRAG-Bench', version, 'data/documents/test.parquet', 'raw/documents.parquet', '6b0747bf160af9427b12101537d53056ac592ada9831c1a98ae01fa50a8d2a9f'),
    ]);
    await writeLines(join(folder, 'questions.jsonl'), rowsOf(join(folder, 'raw/questions.parquet')));
    // The documents are one single block, which has to be unpacked whole.
    if (getHeapStatistics().heap_size_limit < 7e9) throw new Error('This one needs about 8 GB of memory. Put NODE_OPTIONS=--max-old-space-size=8192 in front.');
    console.log(`${await writeLines(join(folder, 'documents.jsonl'), rowsOf(join(folder, 'raw/documents.parquet'), ['doc_id', 'source_type', 'title', 'content']))} documents`);
  } },
};

const [name = '', folder = fileURLToPath(new URL(`data/${name}`, import.meta.url)), ...rest] = process.argv.slice(2);
if (SETS[name]) await SETS[name].get(folder, ...rest);
else for (const [n, s] of Object.entries(SETS)) console.log(`${n.padEnd(11)} ${s.size.padStart(7)}  ${s.what}`);
