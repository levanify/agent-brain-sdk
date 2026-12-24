import { expect, it } from 'vitest';
import { settings } from '../src/config.js';

it('refuses a limit it cannot read, rather than running without one', () => {
  expect(() => settings({ AGENT_BRAIN_MONTHLY_TOKENS: '1,000,000' })).toThrow(/AGENT_BRAIN_MONTHLY_TOKENS.*whole number/);
  expect(settings({ AGENT_BRAIN_MONTHLY_TOKENS: '0' }).monthlyTokenLimit).toBe(0);
});
it('treats a setting left empty as not set', () => {
  expect(settings({ AGENT_BRAIN_MONTHLY_TOKENS: '', AGENT_BRAIN_LLM: ' ', PORT: '' })).toMatchObject({ monthlyTokenLimit: null, organiser: undefined, port: 4747 });
});
