import { expect, it } from 'vitest';
import { settings } from '../src/config.js';

it('refuses a limit it cannot read, rather than running without one', () => {
  expect(() => settings({ AGENT_BRAIN_MONTHLY_TOKENS: '1,000,000' })).toThrow(/AGENT_BRAIN_MONTHLY_TOKENS.*whole number/);
  expect(settings({ AGENT_BRAIN_MONTHLY_TOKENS: '0' }).monthlyTokenLimit).toBe(0);
  expect(settings({ AGENT_BRAIN_CALLS_AT_ONCE: '8' }).callsAtOnce).toBe(8);
  expect(() => settings({ AGENT_BRAIN_CALLS_AT_ONCE: '0' })).toThrow('AGENT_BRAIN_CALLS_AT_ONCE');
});
it('treats a setting left empty as not set', () => {
  expect(settings({ AGENT_BRAIN_MONTHLY_TOKENS: '', AGENT_BRAIN_LLM: ' ', PORT: '' })).toMatchObject({ monthlyTokenLimit: null, organiser: undefined, port: 4747 });
});
it('names the setting of the document parser that cannot work', () => {
  expect(() => settings({ AGENT_DOC_PARSER_URL: 'http://me:secret@parser.example' })).toThrow(/^AGENT_DOC_PARSER_URL: (?!.*secret)/);
  expect(() => settings({ AGENT_DOC_PARSER_URL: 'http://parser.example', AGENT_DOC_PARSER_KEY: 'k€y' })).toThrow(/^AGENT_DOC_PARSER_KEY: (?!.*k€y)/);
  expect(settings({ AGENT_DOC_PARSER_URL: 'http://parser.example', AGENT_DOC_PARSER_KEY: 'key' }).parser).toMatchObject({ url: 'http://parser.example', key: 'key' });
});
