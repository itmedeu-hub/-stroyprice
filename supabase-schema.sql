-- СтройПрайс: вставьте весь SQL в Supabase → SQL Editor → New query → Run.
create extension if not exists pgcrypto;

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 140),
  cost_price text not null,
  sale_price text not null,
  unit text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists categories_user_id_idx on public.categories(user_id);
create index if not exists materials_user_id_idx on public.materials(user_id);
create index if not exists materials_category_id_idx on public.materials(category_id);

alter table public.categories enable row level security;
alter table public.materials enable row level security;

drop policy if exists "Users manage own categories" on public.categories;
create policy "Users manage own categories" on public.categories
for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own materials" on public.materials;
create policy "Users manage own materials" on public.materials
for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Realtime для синхронизации между устройствами
do $$ begin
  alter publication supabase_realtime add table public.categories;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.materials;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
