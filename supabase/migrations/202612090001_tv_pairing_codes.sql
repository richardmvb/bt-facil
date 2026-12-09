-- TV pairing codes (docs/tv-code-plan.md, ADR 0009).
-- A TV cannot type the 64-character live token, so the organizer's device trades it for a 6-digit code that
-- is single-use and lives 15 minutes. The TV redeems the code for the real token and keeps the token, never the code.
-- Backward compatible: new tables and functions only; the live link and its RPCs do not change.

begin;

set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- The database stores only hashes of the live tokens, so it cannot derive the read token from the tournament.
-- The device that knows it sends it along with the write token. The plain read token stays here for at most
-- 15 minutes (deleted on use, and on the next create or redeem after it expires) and is the same secret every
-- spectator of the live link already holds.
create table if not exists public.tv_pairing_codes (
  code text primary key check (code ~ '^[0-9]{6}$'),
  local_live_tournament_id uuid not null references public.local_live_tournaments(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  read_token text not null check (length(read_token) = 64),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists tv_pairing_codes_tournament_idx on public.tv_pairing_codes (local_live_tournament_id);
create index if not exists tv_pairing_codes_owner_idx on public.tv_pairing_codes (owner_id);

-- Failed redeems per minute, all callers together. A function that raises rolls its writes back, so a wrong code
-- is counted and answered with null; only the malformed and rate-limited cases raise.
create table if not exists public.tv_code_failures (
  minute timestamptz primary key,
  failures bigint not null default 0
);

alter table public.tv_pairing_codes enable row level security;
alter table public.tv_code_failures enable row level security;
revoke all on public.tv_pairing_codes from public, anon, authenticated;
revoke all on public.tv_code_failures from public, anon, authenticated;
create policy deny_direct_access on public.tv_pairing_codes as restrictive for all to anon, authenticated using (false) with check (false);
create policy deny_direct_access on public.tv_code_failures as restrictive for all to anon, authenticated using (false) with check (false);

create trigger tv_pairing_codes_owner_quota before insert on public.tv_pairing_codes
  for each row execute function app.enforce_owner_quota(50);

create or replace function public.create_tv_code(p_write_token text, p_read_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_tournament public.local_live_tournaments%rowtype;
  v_code text;
  v_expires_at timestamptz := now() + interval '15 minutes';
  v_attempt integer := 0;
begin
  if app.current_user_id() is null then raise exception 'authentication_required'; end if;
  if length(coalesce(p_write_token, '')) <> 64 or length(coalesce(p_read_token, '')) <> 64 then
    raise exception 'invalid_live_token';
  end if;

  -- Both tokens must belong to one tournament owned by the caller.
  select * into v_tournament
  from public.local_live_tournaments
  where write_token_hash = encode(digest(p_write_token, 'sha256'), 'hex')
    and read_token_hash = encode(digest(p_read_token, 'sha256'), 'hex')
    and owner_id = app.current_user_id();
  if not found then raise exception 'invalid_live_token'; end if;

  delete from public.tv_pairing_codes where expires_at <= now();
  if (select count(*) from public.tv_pairing_codes where local_live_tournament_id = v_tournament.id) >= 5 then
    raise exception 'too_many_tv_codes';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_code := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
    begin
      insert into public.tv_pairing_codes (code, local_live_tournament_id, owner_id, read_token, expires_at)
      values (v_code, v_tournament.id, v_tournament.owner_id, p_read_token, v_expires_at);
      exit;
    exception when unique_violation then
      if v_attempt >= 10 then raise exception 'tv_code_unavailable'; end if;
    end;
  end loop;

  return jsonb_build_object('code', v_code, 'expiresAt', v_expires_at);
end;
$$;

-- Returns {"readToken": ...} for a live code and deletes it, or null for a code that does not exist or expired.
create or replace function public.redeem_tv_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_minute timestamptz := date_trunc('minute', now());
  v_row public.tv_pairing_codes%rowtype;
begin
  if coalesce(p_code, '') !~ '^[0-9]{6}$' then raise exception 'invalid_tv_code'; end if;
  if coalesce((select failures from public.tv_code_failures where minute = v_minute), 0) >= 30 then
    raise exception 'tv_code_rate_limited';
  end if;

  delete from public.tv_pairing_codes where expires_at <= now();
  delete from public.tv_pairing_codes where code = p_code returning * into v_row;
  if not found then
    insert into public.tv_code_failures (minute, failures) values (v_minute, 1)
    on conflict (minute) do update set failures = public.tv_code_failures.failures + 1;
    delete from public.tv_code_failures where minute < now() - interval '1 hour';
    return null;
  end if;
  return jsonb_build_object('readToken', v_row.read_token);
end;
$$;

revoke all on function public.create_tv_code(text, text) from public, anon, authenticated;
revoke all on function public.redeem_tv_code(text) from public, anon, authenticated;
grant execute on function public.create_tv_code(text, text) to authenticated;
grant execute on function public.redeem_tv_code(text) to anon, authenticated;

commit;
