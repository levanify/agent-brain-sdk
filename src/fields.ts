/** Kinds of fields that several inputs share. What they take and refuse, and the words for it, are released. */
import { dropping, int, telling, trimmed, withDefault } from '@agent-kit/product/effect/schema';
import { Schema, SchemaTransformation } from 'effect';

type Fields = Schema.Struct.Fields;
type Has<S extends Schema.Top> = Schema.Codec<S['Type'], S['Encoded']>;

/** Fields it does not know are left out: agents send more than was asked for. */
export function object<const F extends Fields>(fields: F): Has<Schema.Struct<F>>;
export function object(fields: Fields): Schema.Top { return dropping(fields); }
/** A list as it is used everywhere here, so not read-only. */
export const list = <S extends Schema.Top>(item: S) => Schema.mutable(Schema.Array(item));
export const atMost = (max: number) => Schema.String.check(Schema.isMaxCodePoints(max));
/** Text with something in it. */
export const line = (max: number) => trimmed.check(Schema.isMinCodePoints(1), Schema.isMaxCodePoints(max));
export const upTo = (max: number) => trimmed.check(Schema.isMaxCodePoints(max)).pipe(withDefault(''));
export const flag = Schema.Boolean.pipe(withDefault(false));
/** Text as it is, with something in it. */
export const needed = (max: number) => Schema.String.check(Schema.isMinCodePoints(1), Schema.isMaxCodePoints(max));
/** Trimmed, and in small letters. */
export const small = Schema.String.pipe(Schema.decodeTo(Schema.String, SchemaTransformation.transform({ decode: (text) => text.trim().toLowerCase(), encode: (text) => text })));

const asNumber = (value: unknown): number => (typeof value === 'symbol' ? Number.NaN : Number(value));
/** A number, also as the text that addresses and settings are made of. */
export const number = <S extends Schema.Codec<number>>(to: S) => Schema.Unknown.pipe(Schema.decodeTo(to, SchemaTransformation.transform({ decode: asNumber, encode: (value): unknown => value })));
export const whole = (min: number, max?: number) => number(max === undefined ? int.check(Schema.isGreaterThanOrEqualTo(min)) : int.check(Schema.isGreaterThanOrEqualTo(min), Schema.isLessThanOrEqualTo(max)));

/** A moment, also as text. */
export const date = Schema.Unknown.pipe(
  Schema.decodeTo(Schema.Date, SchemaTransformation.transform({
    decode: (value) => new Date(value instanceof Date || typeof value === 'number' ? value : typeof value === 'string' || Array.isArray(value) ? String(value) : asNumber(value)), encode: (value): unknown => value })),
  telling(() => 'Invalid input: expected date, received Date'));

const YES = ['true', '1', 'yes', 'on', 'y', 'enabled'];
const NO = ['false', '0', 'no', 'off', 'n', 'disabled'];
/** Yes or no, also in the words that addresses use. */
export const yesNo = Schema.Union([Schema.Boolean, Schema.String]).pipe(
  Schema.decodeTo(Schema.Unknown, SchemaTransformation.transform({
    decode: (value): unknown => { const word = String(value).toLowerCase(); return YES.includes(word) ? true : NO.includes(word) ? false : value; }, encode: (value) => value === true })),
  Schema.decodeTo(Schema.Boolean, SchemaTransformation.passthrough({ strict: false })),
  telling(() => `Invalid option: expected one of ${[...YES, ...NO].map((word) => `"${word}"`).join('|')}`));
