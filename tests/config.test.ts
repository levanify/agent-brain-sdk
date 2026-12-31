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
it('says the same about every setting', async () => {
  const named = ['AGENT_BRAIN_DB_POOL', 'AGENT_BRAIN_S3_ENDPOINT', 'AGENT_BRAIN_MAX_FILE_MB', 'AGENT_DOC_PARSER_URL', 'AGENT_BRAIN_CALLS_AT_ONCE', 'AGENT_BRAIN_MONTHLY_TOKENS', 'AGENT_BRAIN_ORIGIN', 'AGENT_BRAIN_URL', 'AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS', 'PORT'];
  const said = (env: Record<string, string>) => { try { return JSON.stringify(settings({ AGENT_BRAIN_HOME: '/home/brain', ...env }), (_, v: unknown) => v === undefined ? 'undefined' : v, 1); } catch (e) { return (e as Error).message; } };
  const every = (value: string) => said(Object.fromEntries(named.map((name) => [name, value])));
  const full = { AGENT_BRAIN_DB: 'postgres://db', AGENT_BRAIN_DB_POOL: ' 7 ', AGENT_BRAIN_LLM: 'anthropic/a', AGENT_BRAIN_LABEL: 'openai/b', AGENT_BRAIN_EMBED: 'openai/c', AGENT_BRAIN_FILES: 's3://b/f', AGENT_BRAIN_S3_ENDPOINT: 'https://s3.example', AGENT_BRAIN_S3_REGION: 'eu', AGENT_BRAIN_MAX_FILE_MB: '1e2',
    AGENT_BRAIN_LOCAL_OCR: 'eng', AGENT_DOC_PARSER_URL: 'https://p.example/', AGENT_DOC_PARSER_KEY: 'k', AGENT_DOC_PARSER_LANGUAGES: 'en, zh-Hans', AGENT_BRAIN_CALLS_AT_ONCE: '32', AGENT_BRAIN_MONTHLY_TOKENS: '0', AGENT_BRAIN_ORIGIN: 'https://brain.example/', AGENT_BRAIN_URL: 'http://b.example/x/', AGENT_BRAIN_KEY: ' k ', AGENT_BRAIN_CREDITS_PER_MILLION_TOKENS: '0.5', HOST: '0.0.0.0', PORT: '0', OWNER_KEY: 'o', HOST_APP_URL: 'h', AGENT_ACCESS_ID: '' };
  await expect([said({}), said(full), ...['x', '-1', '1.5', '99999', 'ftp://x', '0'].map((v) => `${v}\n${every(v)}`)].join('\n\n')).toMatchFileSnapshot('doors/settings.txt');
});
