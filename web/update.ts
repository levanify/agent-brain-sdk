/** What happens next on the dashboard: the only place that changes the model. It calculates, and leaves the rest to `perform`. */
import { home, read } from './address.js';
import type { Batch, Command, Job, Message, Model, Page, Policy, Removing, Sent, Tended } from './model.js';
import { change, filtersOf } from './policy.js';
import { plural } from './words.js';

type Next = readonly [Model, readonly Command[]];
const stay = (model: Model): Next => [model, []];

/** Does more after what happened before. */
function then([model, commands]: Next, next: (model: Model) => Next): Next {
  const [last, more] = next(model);
  return [last, [...commands, ...more]];
}
const also = (...commands: Command[]) => (model: Model): Next => [model, commands];
const say = (text: string, bad = false) => (model: Model): Next => {
  const id = model.toast.id + 1;
  return [{ ...model, toast: { id, text, bad, on: true } }, [{ do: 'quiet', toast: id, after: bad ? 8000 : 3500 }]];
};
const free = (key: string) => (model: Model): Model => ({ ...model, busy: new Set([...model.busy].filter((k) => k !== key)) });

const pageOf = ({ screen }: Model): Page | undefined => (screen.is === 'open' ? screen.page : undefined);
/** Changes what is on this page, if it is still the one that is open. */
const on = <Is extends Page['is']>(model: Model, is: Is, next: (page: Extract<Page, { is: Is }>) => Page): Model => {
  const { screen } = model;
  return screen.is === 'open' && isPage(screen.page, is) ? { ...model, screen: { ...screen, page: next(screen.page) } } : model;
};
const isPage = <Is extends Page['is']>(page: Page, is: Is): page is Extract<Page, { is: Is }> => page.is === is;

const press = (model: Model, job: Job): Next => {
  if (model.busy.has(job.key)) return stay(model);
  const busy = { ...model, busy: new Set([...model.busy, job.key]) };
  return then(job.first === undefined ? stay(busy) : say(job.first)(busy), also({ do: 'call', job }));
};

/** What a reading did, for whoever started it. */
const whatWasRead = ({ labelled, organised }: Tended): string => [
  labelled && `Labelled ${plural(labelled.sources, 'source')}.`, organised && `Took ${plural(organised.claims, 'fact')} from ${plural(organised.sources, 'source')}.`,
].filter(Boolean).join(' ') || 'Nothing was done: it is already being done, or no model is set.';

function follow(model: Model, { key, said, then: next }: Job, answer: unknown): Next {
  const told = said === undefined ? stay(model) : say(said)(model);
  const over = (): Next => { const [m, commands] = told; return [free(key)(m), commands]; };
  switch (next.is) {
    case 'stay': return over();
    case 'again': return then(over(), also({ do: 'show' }));
    case 'go': return then(over(), also({ do: 'go', to: next.to }));
    case 'made': return then(over(), also({ do: 'go', to: home((answer as { brain: { id: string } }).brain.id) }));
    // Pressed again before the lists are new, it would be sent for something that is not there.
    case 'fill': return then(told, also({ do: 'fill', key, base: next.base, form: next.form }));
    case 'empty': return then(over(), also({ do: 'empty', form: next.form }));
    case 'relabelled': return then(then(over(), say(`${plural((answer as { sources: number }).sources, 'source')} will be labelled again.`)), also({ do: 'show' }));
    case 'tended': return then(say(whatWasRead(answer as Tended))(model), also({ do: 'call', job: { key, calls: [{ method: 'GET', path: `${next.base}/overview` }], then: { is: 'pending' } } }));
    case 'pending': return stay(on(free(key)(model), 'feeding', (page) => ({ ...page, pending: (answer as { pending: number }).pending })));
  }
}

/** The next file of those that came together. Whether it is from outside is asked when it goes. */
function sendNext(model: Model, batch: Batch): Next {
  const [next, ...left] = batch.left;
  const others = model.batches.filter((b) => b.id !== batch.id);
  if (!next) return stay({ ...model, batches: others });
  const line: Sent = { id: next.id, name: next.file.name, became: null };
  const shown = batch.run === model.run ? on(model, 'feeding', (page) => ({ ...page, sent: [...page.sent, line] })) : model;
  return [{ ...shown, batches: [...others, { ...batch, left }] }, [{ do: 'send', batch, id: next.id, file: next.file }]];
}

function decide(model: Model, removing: Removing, yes: boolean, linked: boolean): Next {
  const closed = { ...model, removing: null };
  return yes ? [closed, [{ do: 'remove', removing, linked }]] : stay(free(removing.key)(closed));
}

function loaded(model: Model, message: Extract<Message, { is: 'loaded' | 'failed' }>): Next {
  // A slower page must not replace the one opened after it.
  if (message.run !== model.asked) return stay(model);
  const { removing } = model;
  const next = { ...(removing ? free(removing.key)(model) : model), run: message.run, unfolded: new Set<string>(), removing: null };
  if (message.is === 'loaded') return stay({ ...next, screen: { is: 'open', ...message.open } });
  return stay({ ...next, screen: message.signedOut ? { is: 'door', hash: message.hash } : { is: 'problem', message: message.message } });
}

const changePolicy = (model: Model, whose: 'mine' | 'brain', next: (policy: Policy) => Policy): Model => on(model, 'filters', (page) => ({ ...page, [whose]: next(page[whose]) }));

export function update(model: Model, message: Message): Next {
  switch (message.is) {
    case 'moved': {
      const [run, address] = [model.asked + 1, read(message.hash)];
      const next = { ...model, asked: run };
      return address ? [next, [{ do: 'load', run, address, hash: message.hash }]] : loaded(next, { is: 'failed', run, hash: message.hash, signedOut: false, message: 'URI malformed' });
    }
    case 'loaded': case 'failed': return loaded(model, message);
    case 'goes': return [model, [{ do: 'go', to: message.to }]];
    case 'unfolded': {
      const unfolded = new Set(model.unfolded);
      if (!unfolded.delete(message.key)) unfolded.add(message.key);
      return stay({ ...model, unfolded });
    }
    case 'pressed': return press(model, message.job);
    case 'asks': return [model, [{ do: 'confirm', words: message.words, job: message.job }]];
    case 'answered': return follow(model, message.job, message.answer);
    case 'refused': return say(message.message, true)(free(message.key)(model));
    case 'filled': {
      const next = on(free(message.key)(model), 'feeding', (page) => ({ ...page, rules: message.rules, gaps: message.gaps }));
      return [next, message.form === undefined ? [] : [{ do: 'empty', form: message.form }]];
    }
    case 'wrong': return say(message.message, true)(model);
    case 'quiet': return stay(message.toast === model.toast.id ? { ...model, toast: { ...model.toast, on: false } } : model);

    case 'chose': return stay(on(model, 'sources', (page) => {
      const chosen = new Map(page.chosen);
      for (const { id, title } of message.those) if (!message.on) chosen.delete(id); else if (!chosen.has(id)) chosen.set(id, title);
      return { ...page, chosen };
    }));
    case 'removes': {
      const key = `remove ${message.base}`;
      if (model.busy.has(key)) return stay(model);
      return [{ ...model, busy: new Set([...model.busy, key]) }, [{ do: 'link', removing: { base: message.base, key, chosen: message.chosen, after: message.after } }]];
    }
    case 'linked': return stay({ ...model, last: model.last + 1, removing: { ...message.removing, id: model.last + 1 } });
    case 'decided': return model.removing ? decide(model, model.removing, message.yes, message.linked) : stay(model);
    case 'removed': {
      const { key, after } = message.removing;
      return follow(model, { key, calls: [], said: `Removed ${plural(message.sources, 'source')} and ${plural(message.claims, 'fact')}.`, then: after }, null);
    }

    case 'rule': return stay({ ...changePolicy(model, message.whose, (policy) => ({ ...policy, rules: change(policy.rules, model.last + 1, message.change) })), last: model.last + 2 });
    case 'savesPolicy': {
      const page = pageOf(model);
      if (page?.is !== 'filters') return stay(model);
      const { base, whose, screen, extract } = message;
      const filters = filtersOf(page[whose].rules, whose === 'brain');
      if (typeof filters === 'string') return say(filters, true)(model);
      return press(model, { key: `policy ${whose}`, calls: [{ method: 'PUT', path: `${base}/policies/${whose}`, body: { filters, screen, extract } }], said: 'Saved. It holds for what is fed from now on.', then: { is: 'stay' } });
    }

    // It holds for the files that wait too.
    case 'outside': return stay({ ...on(model, 'feeding', (page) => ({ ...page, outside: message.on })), batches: model.batches.map((b) => (b.run === model.run ? { ...b, outside: message.on } : b)) });
    case 'over': return stay(on(model, 'feeding', (page) => (page.over === message.on ? page : { ...page, over: message.on })));
    case 'dropped': {
      const page = pageOf(model);
      if (page?.is !== 'feeding') return stay(model);
      const left = message.files.map((file, i) => ({ id: model.last + 2 + i, file }));
      return sendNext({ ...model, last: model.last + 1 + left.length }, { id: model.last + 1, run: model.run, base: message.base, outside: page.outside, left });
    }
    case 'arrived': {
      const next = on(model, 'feeding', (page) => ({ ...page, sent: page.sent.map((s) => (s.id === message.id ? { ...s, became: message.became } : s)) }));
      const batch = next.batches.find((b) => b.id === message.batch);
      return batch ? sendNext(next, batch) : stay(next);
    }
  }
}
