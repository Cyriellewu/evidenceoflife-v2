-- First-party product analytics: one row per client event (timer_completed,
-- plan_scheduled, recap_viewed, core_loop_completed, client_error,
-- account_created, ...). GA4 / Amplitude are not configured in production, so
-- events are stored here instead.
--
-- Write-only from the app: the client only ever INSERTs (no read-back). There
-- are deliberately NO select / update / delete policies; the owner reads with
-- the SQL editor or the service role (which bypasses RLS).
--
-- Anon inserts are allowed because landing / auth funnel events
-- (landing_page_view, sign_up_clicked, ...) fire before login. Anon rows must
-- have user_id null; authenticated rows must carry their own auth.uid().
-- Size limits below bound the cost of a spammed insert.

create table if not exists public.app_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  event text not null check (char_length(event) <= 64),
  props jsonb not null default '{}'::jsonb check (pg_column_size(props) <= 2048),
  path text check (path is null or char_length(path) <= 200),
  session_id text check (session_id is null or char_length(session_id) <= 64)
);

create index if not exists app_events_event_created_at_idx
  on public.app_events (event, created_at);

alter table public.app_events enable row level security;

revoke all on public.app_events from anon, authenticated;
grant insert on public.app_events to anon, authenticated;
-- The identity column needs usage on its sequence for inserts.
grant usage on sequence public.app_events_id_seq to anon, authenticated;

create policy "Signed-in users can insert their own events"
  on public.app_events for insert to authenticated
  with check (user_id = auth.uid());

create policy "Anonymous visitors can insert events without a user"
  on public.app_events for insert to anon
  with check (user_id is null);
