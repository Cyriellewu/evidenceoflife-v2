-- Scope personal access keys by kind and allow optional expiry.
--
-- 'widget' keys (eolw_ prefix) serve the iOS widget via widget-api.
-- 'mcp' keys (eolm_ prefix) will serve the eol-mcp edge function.
-- RLS is unchanged: owners may still only select and delete their own rows;
-- minting and touching stay with the edge functions (service role).
-- Apply this BEFORE deploying the widget-api build that reads these columns.

alter table public.widget_tokens
  add column if not exists kind text not null default 'widget';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'widget_tokens_kind_check'
      and conrelid = 'public.widget_tokens'::regclass
  ) then
    alter table public.widget_tokens
      add constraint widget_tokens_kind_check check (kind in ('widget', 'mcp'));
  end if;
end $$;

alter table public.widget_tokens
  add column if not exists expires_at timestamptz;

create index if not exists widget_tokens_user_id_kind_idx
  on public.widget_tokens(user_id, kind);
