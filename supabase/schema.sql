-- Run this in your Supabase Dashboard -> SQL Editor.
-- Creates saved_items and reading_history with strict Row Level Security (RLS).

create table if not exists public.saved_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  title text not null default '',
  source text not null default '',
  type text not null default '',
  domain text not null default '',
  published text not null default '',
  date text not null default '',
  excerpt text not null default '',
  summary text not null default '',
  url text not null default '',
  saved_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.reading_history (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  title text not null default '',
  source text not null default '',
  type text not null default '',
  domain text not null default '',
  published text not null default '',
  date text not null default '',
  excerpt text not null default '',
  summary text not null default '',
  url text not null default '',
  read_at timestamptz not null default now(),
  read_date text not null default '',
  primary key (user_id, id)
);

create index if not exists idx_saved_items_user_saved_at
  on public.saved_items (user_id, saved_at desc);

create index if not exists idx_reading_history_user_read_at
  on public.reading_history (user_id, read_at desc);

alter table public.saved_items enable row level security;
alter table public.reading_history enable row level security;

grant select, insert, update, delete on public.saved_items to authenticated;
grant select, insert, update, delete on public.reading_history to authenticated;

-- RLS policies for saved_items
create policy "saved_items_select_own"
  on public.saved_items for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "saved_items_insert_own"
  on public.saved_items for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "saved_items_update_own"
  on public.saved_items for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "saved_items_delete_own"
  on public.saved_items for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS policies for reading_history
create policy "reading_history_select_own"
  on public.reading_history for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "reading_history_insert_own"
  on public.reading_history for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "reading_history_update_own"
  on public.reading_history for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "reading_history_delete_own"
  on public.reading_history for delete
  to authenticated
  using ((select auth.uid()) = user_id);
