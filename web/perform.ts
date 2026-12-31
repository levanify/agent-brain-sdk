/** Does what `update` asks for, and says what came of it. */
import { call, linkedTo, lists, load, Problem, remove } from './api.js';
import type { Send } from './dom.js';
import type { Command, Job } from './model.js';
import type { FileResult } from '../src/types.js';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

async function run({ calls }: Job): Promise<unknown> {
  let answer: unknown = null;
  for (const one of calls) answer = await call(one);
  return answer;
}

/** `opened`: a page that was asked for is there now. */
export function perform(command: Command, send: Send, opened: (run: number) => void): void {
  /** What was started under this name failed, so its button can be pressed again. */
  const refused = (key: string) => (e: unknown) => { send({ is: 'refused', key, message: messageOf(e) }); };
  switch (command.do) {
    case 'load':
      load(command.address).then((open) => { send({ is: 'loaded', run: command.run, open }); opened(command.run); }, (e: unknown) => {
        send({ is: 'failed', run: command.run, hash: command.hash, signedOut: e instanceof Problem && e.status === 401, message: messageOf(e) });
      });
      return;
    case 'show': send({ is: 'moved', hash: location.hash }); return;
    case 'go': if (location.hash === command.to) send({ is: 'moved', hash: command.to }); else location.hash = command.to; return;
    case 'call': run(command.job).then((answer) => { send({ is: 'answered', job: command.job, answer }); }, refused(command.job.key)); return;
    case 'confirm': if (confirm(command.words)) send({ is: 'pressed', job: command.job }); return;
    case 'fill': lists(command.base).then((now) => { send({ is: 'filled', key: command.key, form: command.form, ...now }); }, refused(command.key)); return;
    case 'empty': document.forms.namedItem(command.form)?.reset(); return;
    case 'link': linkedTo(command.removing).then((along) => { send({ is: 'linked', removing: { ...command.removing, ...along } }); }, refused(command.removing.key)); return;
    case 'remove': remove(command.removing, command.linked).then((gone) => { send({ is: 'removed', removing: command.removing, ...gone }); }, refused(command.removing.key)); return;
    case 'send': {
      const { batch, id, file } = command;
      call<FileResult>({ method: 'POST', path: `${batch.base}/files?name=${encodeURIComponent(file.name)}${batch.outside ? '&external=true' : ''}`, body: file })
        .then((became) => { send({ is: 'arrived', batch: batch.id, id, became }); }, (e: unknown) => { send({ is: 'arrived', batch: batch.id, id, became: { failed: messageOf(e) } }); });
      return;
    }
    case 'quiet': setTimeout(() => { send({ is: 'quiet', toast: command.toast }); }, command.after); return;
  }
}
