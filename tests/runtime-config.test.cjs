const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const root = path.join(__dirname, '..');
const target = path.join(root, 'public', 'runtime-config.js');

test('runtime config rejects an invalid domain move date', () => {
  const previous = fs.readFileSync(target, 'utf8');
  try {
    const result = spawnSync(process.execPath, ['scripts/generate-runtime-config.cjs'], {
      cwd: root,
      env: { ...process.env, NG_APP_DOMAIN_MOVE_DATE: 'not-a-date' },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /NG_APP_DOMAIN_MOVE_DATE must use YYYY-MM-DD/);
  } finally {
    fs.writeFileSync(target, previous);
  }
});

test('runtime config accepts the cutover date', () => {
  const previous = fs.readFileSync(target, 'utf8');
  try {
    const result = spawnSync(process.execPath, ['scripts/generate-runtime-config.cjs'], {
      cwd: root,
      env: { ...process.env, NG_APP_DOMAIN_MOVE_DATE: '2026-12-15' },
      encoding: 'utf8',
    });
    assert.equal(result.status, 0);
  } finally {
    fs.writeFileSync(target, previous);
  }
});
