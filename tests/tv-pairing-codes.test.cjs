const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { PGlite } = require('@electric-sql/pglite');
const { FAKE_SUPABASE_SQL } = require('./support/fake-supabase.cjs');

const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const liveId = '20000000-0000-4000-8000-000000000001';
const writeToken = 'a'.repeat(64);
const readToken = 'b'.repeat(64);
const database = new PGlite();

const as = (user) => database.exec(`select set_config('request.jwt.claim.sub', '${user ?? ''}', false)`);
const createCode = async (write = writeToken, read = readToken) =>
  (await database.query('select public.create_tv_code($1, $2) as value', [write, read])).rows[0].value;
const redeem = async (code) =>
  (await database.query('select public.redeem_tv_code($1) as value', [code])).rows[0].value;
const count = async (table) => (await database.query(`select count(*)::int as n from public.${table}`)).rows[0].n;

test.before(async () => {
  await database.exec(`
    ${FAKE_SUPABASE_SQL}
    create function extensions.digest(text, text) returns bytea language sql immutable as $$ select convert_to($1, 'UTF8') $$;
    create function extensions.gen_random_bytes(integer) returns bytea language sql volatile as $$
      select decode(string_agg(lpad(to_hex((random() * 255)::int), 2, '0'), ''), 'hex') from generate_series(1, $1)
    $$;
    create schema app;
    create function app.current_user_id() returns uuid language sql stable as $$ select auth.uid() $$;
    create function app.enforce_owner_quota() returns trigger language plpgsql as $$ begin return new; end $$;
    create table public.local_live_tournaments (
      id uuid primary key, owner_id uuid, read_token_hash text, write_token_hash text, state jsonb, status text
    );
  `);
  await database.exec(
    fs.readFileSync(path.join(__dirname, '../supabase/migrations/202612090001_tv_pairing_codes.sql'), 'utf8'),
  );
  await database.exec(`insert into auth.users values ('${owner}'), ('${other}')`);
  await database.query(
    `insert into public.local_live_tournaments values ($1, $2, encode(extensions.digest($3, 'sha256'), 'hex'),
       encode(extensions.digest($4, 'sha256'), 'hex'), '{}'::jsonb, 'active')`,
    [liveId, owner, readToken, writeToken],
  );
});
test.after(async () => {
  await database.close();
});
test.beforeEach(async () => {
  await database.exec('reset role');
  await database.exec('delete from public.tv_pairing_codes; delete from public.tv_code_failures');
});

test('o dono troca os dois tokens por um código de 6 dígitos que vale 15 minutos', async () => {
  await database.exec('set role authenticated');
  await as(owner);
  const { code, expiresAt } = await createCode();
  assert.match(code, /^[0-9]{6}$/);
  const minutes = (new Date(expiresAt).getTime() - Date.now()) / 60000;
  assert.ok(minutes > 14.5 && minutes <= 15, `expira em ${minutes} minutos`);
});

test('quem tem o código recebe o token de leitura, uma única vez', async () => {
  await database.exec('set role authenticated');
  await as(owner);
  const { code } = await createCode();
  await database.exec('reset role; set role anon');
  assert.deepEqual(await redeem(code), { readToken });
  assert.equal(await redeem(code), null);
});

test('um código vencido não funciona e some', async () => {
  await database.exec('set role authenticated');
  await as(owner);
  const { code } = await createCode();
  await database.exec('reset role');
  await database.exec(`update public.tv_pairing_codes set expires_at = now() - interval '1 second'`);
  await database.exec('set role anon');
  assert.equal(await redeem(code), null);
  await database.exec('reset role');
  assert.equal(await count('tv_pairing_codes'), 0);
});

test('só o dono, com os dois tokens do mesmo torneio, pede um código', async () => {
  await database.exec('set role authenticated');
  await as(other);
  await assert.rejects(createCode(), /invalid_live_token/);
  await as(owner);
  await assert.rejects(createCode(writeToken, 'c'.repeat(64)), /invalid_live_token/);
  await assert.rejects(createCode('c'.repeat(64), readToken), /invalid_live_token/);
  await assert.rejects(createCode('curto', readToken), /invalid_live_token/);
  await database.exec('set role anon');
  await assert.rejects(createCode(), /permission denied/);
  await database.exec('reset role; set role authenticated');
  await as('');
  await assert.rejects(createCode(), /authentication_required/);
});

test('cada torneio tem no máximo 5 códigos abertos', async () => {
  await database.exec('set role authenticated');
  await as(owner);
  const codes = new Set();
  for (let index = 0; index < 5; index++) codes.add((await createCode()).code);
  assert.equal(codes.size, 5);
  await assert.rejects(createCode(), /too_many_tv_codes/);
});

test('um código malformado é recusado sem contar como tentativa', async () => {
  await database.exec('set role anon');
  for (const bad of ['12345', '1234567', 'abcdef', '12 345', '']) {
    await assert.rejects(redeem(bad), /invalid_tv_code/);
  }
  await database.exec('reset role');
  assert.equal(await count('tv_code_failures'), 0);
});

test('depois de 30 erros no mesmo minuto o resgate é bloqueado, mesmo para um código certo', async () => {
  await database.exec('set role authenticated');
  await as(owner);
  const { code } = await createCode();
  await database.exec('reset role');
  // Pin the minute bucket so the test does not straddle a minute boundary.
  await database.exec(`insert into public.tv_code_failures values (date_trunc('minute', now()), 29)`);
  await database.exec('set role anon');
  const wrong = code === '000000' ? '000001' : '000000';
  assert.equal(await redeem(wrong), null);
  await assert.rejects(redeem(code), /tv_code_rate_limited/);
  await database.exec('reset role');
  assert.equal(await count('tv_pairing_codes'), 1);
});

test('as tabelas só se leem pelas funções', async () => {
  await database.exec('set role anon');
  await assert.rejects(database.query('select * from public.tv_pairing_codes'), /permission denied/);
  await assert.rejects(database.query('select * from public.tv_code_failures'), /permission denied/);
  await database.exec('reset role; set role authenticated');
  await assert.rejects(database.query('select * from public.tv_pairing_codes'), /permission denied/);
});

test('apagar o torneio apaga os códigos dele', async () => {
  await database.exec('set role authenticated');
  await as(owner);
  await createCode();
  await database.exec('reset role');
  await database.query('delete from public.local_live_tournaments where id = $1', [liveId]);
  assert.equal(await count('tv_pairing_codes'), 0);
});
