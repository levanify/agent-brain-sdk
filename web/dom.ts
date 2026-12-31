/** Draws what the views describe. Text is always text, so a fed email cannot add markup. */
import type { Message } from './model.js';

type Value = string | number | boolean | null | undefined;
/** What happens there, as a message for `update`. */
type On<Kind extends Event = Event> = (event: Kind) => Message | undefined;
interface Handlers {
  onclick?: On<MouseEvent>; onsubmit?: On<SubmitEvent>; onchange?: On; oninput?: On; onclose?: On;
  ondragover?: On<DragEvent>; ondragleave?: On<DragEvent>; ondrop?: On<DragEvent>;
}
/** `key`: the same thing among its neighbours, wherever it moves to. Another key makes a new one, with empty fields. */
export type Props = Handlers & { key?: string | number; modal?: true } & { [name: string]: Value | On<never> };

/** An element as it should be. */
export class Tag {
  readonly name: string; readonly props: Props; readonly children: readonly Child[];
  constructor(name: string, props: Props, children: readonly Child[]) { this.name = name; this.props = props; this.children = children; }
}
/** Something that draws itself, once. It says what happened there through `send`. */
export class Island {
  readonly key: string; readonly make: (send: Send) => Element;
  constructor(key: string, make: (send: Send) => Element) { this.key = key; this.make = make; }
}
type Child = Tag | Island | string;
export type View = Child | false | null | undefined | readonly View[];
export type Send = (message: Message) => void;

const isProps = (first: View | Props): first is Props => typeof first === 'object' && first !== null && !Array.isArray(first) && !(first instanceof Tag) && !(first instanceof Island);
const flat = (views: readonly View[]): Child[] => views.flatMap((v) => (Array.isArray(v) ? flat(v as readonly View[]) : v ? [v as Child] : []));

/** h('a.button', { href, onclick }, 'text', child, [more]). What is false, null or empty is not there. */
export function h(name: string, first?: Props | View, ...rest: readonly View[]): Tag {
  return isProps(first) ? new Tag(name, first, flat(rest)) : new Tag(name, {}, flat([first, ...rest]));
}

const SVG = 'http://www.w3.org/2000/svg';
const inSvg = new Set(['svg', 'g', 'line', 'circle', 'text', 'path', 'title']);
/** An empty element: `svg.map`, `h2`. */
export function made(tag: string): HTMLElement | SVGElement {
  const [name = 'div', ...classes] = tag.split('.');
  const el = inSvg.has(name) ? document.createElementNS(SVG, name) as SVGElement : document.createElement(name);
  if (classes.length) el.setAttribute('class', classes.join(' '));
  return el;
}

/** What each element was drawn from. Its listeners look here, so they always do what stands there now. */
const drawn = new WeakMap<Node, Child>();
const listening = new WeakMap<Element, Set<string>>();
const isGone = (v: unknown): boolean => v === undefined || v === null || v === false;

function set(el: Element, name: string, value: unknown, isNew: boolean) {
  if (isNew && isGone(value)) return;
  if (name === 'value' && 'value' in el) { if (isNew || el.value !== value) el.value = value ?? ''; return; }
  // After somebody clicked, only the property says whether it is checked.
  if (name === 'checked' && !isNew && el instanceof HTMLInputElement) { el.checked = value === true; return; }
  if (isGone(value)) el.removeAttribute(name); else el.setAttribute(name, value === true ? '' : String(value));
}
function fill(el: Element, props: Props, before: Props, send: Send, isNew: boolean) {
  for (const name of new Set([...Object.keys(props), ...Object.keys(before)])) {
    if (name === 'key' || name === 'modal') continue;
    if (name.startsWith('on')) {
      const all = listening.get(el) ?? new Set();
      if (!all.has(name)) el.addEventListener(name.slice(2), (event) => { heard(el, name, event, send); });
      listening.set(el, all.add(name));
    } else if (props[name] !== before[name]) set(el, name, props[name], isNew);
  }
}
function heard(el: Element, name: string, event: Event, send: Send) {
  const now = drawn.get(el);
  const on = now instanceof Tag ? now.props[name] : undefined;
  const message = typeof on === 'function' ? (on as On)(event) : undefined;
  if (message) send(message);
}

const keyOf = (child: Child): string | number | undefined => (typeof child === 'string' ? undefined : child instanceof Island ? child.key : child.props.key);
/** Whether one can become the other. Anything else is drawn anew. */
const isSame = (a: Child | undefined, b: Child): boolean => a !== undefined && keyOf(a) === keyOf(b)
  && (typeof a === 'string' ? typeof b === 'string' : a instanceof Island ? b instanceof Island : b instanceof Tag && a.name === b.name);

function create(child: Child, send: Send): Node {
  if (typeof child === 'string') return document.createTextNode(child);
  if (child instanceof Island) return child.make(send);
  const el = made(child.name);
  fill(el, child.props, {}, send, true);
  patch(el, child.children, send);
  return el;
}
function become(node: Node, before: Child, child: Child, send: Send) {
  if (typeof child === 'string') { if (before !== child) node.textContent = child; return; }
  if (!(child instanceof Tag) || !(before instanceof Tag) || !(node instanceof Element)) return;
  fill(node, child.props, before.props, send, false);
  patch(node, child.children, send);
}

/** Makes what is inside `parent` as `children` say. What is still the same stays, with what was typed in it. */
export function patch(parent: Element, children: readonly Child[], send: Send) {
  const left = [...parent.childNodes];
  const nodes = children.map((child) => {
    const at = left.findIndex((node) => isSame(drawn.get(node), child));
    const [old] = at < 0 ? [] : left.splice(at, 1);
    const before = old && drawn.get(old);
    if (old && before) become(old, before, child, send);
    const node = old ?? create(child, send);
    drawn.set(node, child);
    return node;
  });
  for (const node of left) node.remove();
  nodes.forEach((node, i) => {
    if (parent.childNodes[i] !== node) parent.insertBefore(node, parent.childNodes[i] ?? null);
    const child = children[i];
    if (child instanceof Tag && child.props.modal && node instanceof HTMLDialogElement && !node.open) node.showModal();
  });
}
/** Where the form of this event has its fields. */
export const fieldsOf = (event: Event): Record<string, string> => {
  const { currentTarget: form } = event;
  return form instanceof HTMLFormElement ? Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, typeof value === 'string' ? value : value.name])) : {};
};
export const valueOf = ({ currentTarget: el }: Event): string => (el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : '');
export const isChecked = ({ currentTarget: el }: Event): boolean => el instanceof HTMLInputElement && el.checked;
