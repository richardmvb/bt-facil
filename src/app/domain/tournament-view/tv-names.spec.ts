import { describe, expect, it } from 'vitest';
import { initialsOf, shortName } from './tv-names';

describe('initialsOf', () => {
  it('takes the first letter of the first two words, in capitals', () => {
    expect(initialsOf('ana lima')).toBe('AL');
    expect(initialsOf('  Maria da Silva ')).toBe('MD');
  });

  it('gives one letter for a single word and nothing for a blank name', () => {
    expect(initialsOf('Duda')).toBe('D');
    expect(initialsOf('   ')).toBe('');
  });
});

describe('shortName', () => {
  it('keeps the first name and the initial of the second word', () => {
    expect(shortName('Ana Lima')).toBe('Ana L.');
    expect(shortName('maria da Silva')).toBe('maria D.');
  });

  it('leaves a single word alone', () => {
    expect(shortName('Duda')).toBe('Duda');
    expect(shortName('')).toBe('');
  });
});
