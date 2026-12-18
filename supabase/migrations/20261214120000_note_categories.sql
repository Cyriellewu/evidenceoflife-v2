-- Cross-device sync for the Library > Notes category tabs (names, colours,
-- order). Until now these lived only in localStorage.
--
-- One row per user holding the whole ordered list as a small jsonb array of
-- { id, name, color, order } objects: the list is always read and written as a
-- unit, never queried by element, so a single primary-key lookup is the
-- cheapest shape (no per-category rows, no join, no extra index needed).
-- Owner-only RLS. The client falls back to localStorage while this table is
-- absent, so it is safe to deploy the app before or after applying this.

create table if not exists public.note_categories (
  user_id uuid primary key references auth.users(id) on delete cascade,
  categories jsonb not null default '[]'::jsonb
    check (jsonb_typeof(categories) = 'array' and pg_column_size(categories) <= 16384),
  updated_at timestamptz not null default now()
);

alter table public.note_categories enable row level security;

drop policy if exists "Users can view their own note categories" on public.note_categories;
create policy "Users can view their own note categories"
  on public.note_categories
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own note categories" on public.note_categories;
create policy "Users can insert their own note categories"
  on public.note_categories
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own note categories" on public.note_categories;
create policy "Users can update their own note categories"
  on public.note_categories
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own note categories" on public.note_categories;
create policy "Users can delete their own note categories"
  on public.note_categories
  for delete
  using (auth.uid() = user_id);

drop trigger if exists update_note_categories_updated_at on public.note_categories;
create trigger update_note_categories_updated_at
  before update on public.note_categories
  for each row execute function public.update_updated_at_column();
