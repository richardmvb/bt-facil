import { describe, expect, it } from 'vitest';
import { formatTvCode, isCompleteTvCode, normalizeTvCode } from './tv-code';

describe('TV code', () => {
  it('keeps only the digits, up to 6', () => {
    expect(normalizeTvCode('482 173')).toBe('482173');
    expect(normalizeTvCode(' 4-8-2 abc 1 7 3 9')).toBe('482173');
    expect(normalizeTvCode('abc')).toBe('');
  });

  it('is complete at exactly 6 digits', () => {
    expect(isCompleteTvCode('482173')).toBe(true);
    expect(isCompleteTvCode('48217')).toBe(false);
    expect(isCompleteTvCode('48217a')).toBe(false);
  });

  it('shows a code in two groups, and a short one as typed so far', () => {
    expect(formatTvCode('482173')).toBe('482 173');
    expect(formatTvCode('4821')).toBe('482 1');
    expect(formatTvCode('48')).toBe('48');
    expect(formatTvCode('')).toBe('');
  });
});
