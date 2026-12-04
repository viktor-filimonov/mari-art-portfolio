-- Wardrobe schema. Model keys never live here.
-- pgvector is optional: tag duplicate search works without the extension.

create extension if not exists pgcrypto;

create table if not exists photos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  category text not null,
  colors text[] not null default '{}',
  pattern text not null default 'solid',
  season text not null,
  formality text not null,
  crop_path text not null,
  thumb_path text not null,
  source_photo_id uuid references photos (id) on delete set null,
  beautified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists avatars (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  cutout_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists outfits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  item_ids uuid[] not null default '{}',
  worn_date date,
  occasion text,
  photo_path text,
  avatar_id uuid references avatars (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists items_owner_idx on items (owner_id);
create index if not exists outfits_owner_worn_idx on outfits (owner_id, worn_date);

alter table photos enable row level security;
alter table items enable row level security;
alter table outfits enable row level security;
alter table avatars enable row level security;

create policy photos_own on photos
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy items_own on items
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy outfits_own on outfits
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy avatars_own on avatars
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Tag overlap always works. Embeddings are added only when pgvector exists.
create or replace function find_duplicate_hints(p_item_id uuid)
returns table (item_id uuid, reason text)
language plpgsql
security invoker
as $$
begin
  return query
  select i2.id, 'tags'::text
  from items i1
  join items i2
    on i2.owner_id = i1.owner_id
   and i2.id <> i1.id
   and i2.category = i1.category
   and i2.colors && i1.colors
  where i1.id = p_item_id;
end;
$$;

do $$
begin
  begin
    create extension if not exists vector;
  exception
    when others then
      raise notice 'pgvector absent; duplicate hints stay on tags';
      return;
  end;
  execute 'alter table items add column if not exists embedding vector(768)';
end;
$$;
