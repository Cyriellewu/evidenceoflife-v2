-- First-party product analytics: one row per client event (timer_completed,
-- plan_scheduled, recap_viewed, core_loop_completed, client_error,
-- account_created, ...). GA4 / Amplitude are not configured in production, so
-- events are stored here instead.
--
-- Write-only from the app: the client only ever INSERTs (no read-back). There
-- are deliberately NO select / update / delete policies; the owner reads with
-- the SQL editor or the service role (which bypasses RLS).
--
-- Anon inserts are allowed because landing / auth funnel events fire before
-- login. Anon rows must have user_id null; authenticated rows must carry their
-- own auth.uid(). The anon key is public, so a global per-minute cap protects
-- the free-tier database from being filled by spam (analytics drops for that
-- minute; the app is unaffected).

create table if not exists public.app_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  event text not null check (event ~ '^[a-z][a-z0-9_]{0,63}$'),
  props jsonb not null default '{}'::jsonb
    check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 2048),
  path text check (path is null or char_length(path) <= 200),
  session_id text check (session_id is null or char_length(session_id) <= 64)
);

create index if not exists app_events_event_created_at_idx
  on public.app_events (event, created_at);
create index if not exists app_events_created_at_idx
  on public.app_events (created_at);

alter table public.app_events enable row level security;

-- Clients may only set these four columns; id, created_at and user_id come
-- from defaults.
revoke all on public.app_events from anon, authenticated;
grant insert (event, props, path, session_id) on public.app_events to anon, authenticated;

create policy "Signed-in users can insert their own events"
  on public.app_events for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Anonymous visitors can insert events without a user"
  on public.app_events for insert to anon
  with check (user_id is null);

-- Global rate cap. SECURITY DEFINER because inserting roles cannot SELECT the
-- table. A row-level BEFORE trigger also sees earlier rows of the same bulk
-- insert, so one large POST is capped too.
create or replace function public.app_events_rate_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  if (select count(*) from public.app_events
      where created_at > now() - interval '1 minute') >= 600 then
    raise exception 'app_events rate cap' using errcode = '54000';
  end if;
  return new;
end
$$;

revoke all on function public.app_events_rate_cap() from public, anon, authenticated;

create trigger app_events_rate_cap
  before insert on public.app_events
  for each row execute function public.app_events_rate_cap();
