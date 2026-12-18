-- =====================================================================
-- Einkaufsliste – Supabase Schema
-- Im Supabase Dashboard unter "SQL Editor" komplett ausführen.
-- Danach supabase/seed.sql ausführen (Startdaten).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Läden (Tabs). sort_order = Reihenfolge der Tabs.
-- aliases = Präfixe, an denen der Laden in Sprache/Text erkannt wird
--           (immer kleingeschrieben, z. B. {'e-center','edeka'}).
-- ---------------------------------------------------------------------
create table if not exists public.stores (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  aliases     text[] not null default '{}',
  color       text not null default '#64748b',
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Kategorien / Gänge je Laden. sort_order = Laufweg durch den Markt.
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores(id) on delete cascade,
  name        text not null,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists categories_store_idx on public.categories(store_id, sort_order);

-- ---------------------------------------------------------------------
-- Lernendes Wörterbuch: normalisierter Begriff -> Laden + Kategorie
-- ---------------------------------------------------------------------
create table if not exists public.item_mappings (
  term         text primary key,
  display_name text not null,
  store_id     uuid not null references public.stores(id) on delete cascade,
  category_id  uuid references public.categories(id) on delete set null,
  use_count    integer not null default 1,
  updated_at   timestamptz not null default now()
);
create index if not exists item_mappings_store_idx on public.item_mappings(store_id);

-- ---------------------------------------------------------------------
-- Einkaufsliste. store_id = null  ->  Tab "Unsortiert".
-- ---------------------------------------------------------------------
create table if not exists public.items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,              -- so wie angezeigt, z. B. "2 Liter Milch"
  term        text not null,              -- normalisiert, z. B. "milch"
  store_id    uuid references public.stores(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  checked     boolean not null default false,
  checked_at  timestamptz,
  source      text not null default 'app' check (source in ('app','alexa','import')),
  created_at  timestamptz not null default now()
);
create index if not exists items_active_idx on public.items(checked, store_id);

-- Kategorie muss zum Laden passen – sonst wird sie verworfen.
create or replace function public.items_fix_category()
returns trigger language plpgsql as $$
begin
  if new.category_id is not null then
    if new.store_id is null or not exists (
      select 1 from public.categories c
      where c.id = new.category_id and c.store_id = new.store_id
    ) then
      new.category_id := null;
    end if;
  end if;
  if new.checked and (old is null or not old.checked) then
    new.checked_at := now();
  elsif not new.checked then
    new.checked_at := null;
  end if;
  return new;
end $$;

drop trigger if exists items_fix_category on public.items;
create trigger items_fix_category
  before insert or update on public.items
  for each row execute function public.items_fix_category();

create or replace function public.mappings_fix_category()
returns trigger language plpgsql as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = new.category_id and c.store_id = new.store_id
  ) then
    new.category_id := null;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists mappings_fix_category on public.item_mappings;
create trigger mappings_fix_category
  before insert or update on public.item_mappings
  for each row execute function public.mappings_fix_category();

-- ---------------------------------------------------------------------
-- Row Level Security: nur eingeloggte Nutzer (du + Partner:in).
-- Der Alexa-Webhook nutzt serverseitig den service_role-Key.
-- Registrierung im Dashboard deaktivieren (Auth > Providers > Email >
-- "Allow new users to sign up" aus) und die zwei Accounts manuell anlegen.
-- ---------------------------------------------------------------------
alter table public.stores        enable row level security;
alter table public.categories    enable row level security;
alter table public.item_mappings enable row level security;
alter table public.items         enable row level security;

do $$
declare t text;
begin
  foreach t in array array['stores','categories','item_mappings','items'] loop
    execute format('drop policy if exists "household_all" on public.%I', t);
    execute format(
      'create policy "household_all" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- API-Rechte ausdrücklich vergeben (neue Supabase-Projekte geben neue
-- Tabellen nicht mehr automatisch frei). anon bekommt bewusst nichts.
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete
  on public.stores, public.categories, public.item_mappings, public.items
  to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Realtime aktivieren
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['stores','categories','item_mappings','items'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
