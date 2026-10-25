-- Run this file in the Supabase Dashboard SQL Editor.
-- Each signed-in user can read and modify only their own inventory document.

create table if not exists public.user_inventory (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.user_inventory enable row level security;
revoke all on public.user_inventory from anon;
grant select, insert, update on public.user_inventory to authenticated;

drop policy if exists "Users can read their own inventory" on public.user_inventory;
create policy "Users can read their own inventory"
  on public.user_inventory for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own inventory" on public.user_inventory;
create policy "Users can create their own inventory"
  on public.user_inventory for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own inventory" on public.user_inventory;
create policy "Users can update their own inventory"
  on public.user_inventory for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_inventory'
  ) then
    alter publication supabase_realtime add table public.user_inventory;
  end if;
end
$$;
