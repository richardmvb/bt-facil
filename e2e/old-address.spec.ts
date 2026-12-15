import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from './support/fixtures';

const script = readFileSync('old-address/redirect.js', 'utf8');

function destination(pathname: string, search = '', hash = '', hasData = true): string | undefined {
  let target: string | undefined;
  runInNewContext(script, {
    URLSearchParams,
    location: {
      pathname,
      search,
      hash,
      replace: (value: string) => {
        target = value;
      },
    },
    localStorage: { getItem: () => (hasData ? 'present' : null) },
  });
  return target;
}

test('offers export at the old root but preserves deep links and their query and fragment', () => {
  expect(destination('/setpoint-beach-tennis/')).toBe('/setpoint-beach-tennis/exportar/');
  expect(destination('/setpoint-beach-tennis')).toBe('/setpoint-beach-tennis/exportar/');
  expect(destination('/setpoint-beach-tennis/dashboard/')).toBe('https://btfacil.com.br/dashboard/');
  expect(destination('/setpoint-beach-tennis/tv/', '?invite=abc', '#example')).toBe(
    'https://btfacil.com.br/tv/?invite=abc#example',
  );
  expect(destination('/setpoint-beach-tennis/', '', '', false)).toBe('https://btfacil.com.br/');
});
