-- 011: henvendelser, specialister og rollen Support (idempotent)
-- ---------- Henvendelser og rollen Support ----------
-- Rollen "support" kan kun registrere henvendelser (og se/rette/slette sine egne).
-- Alt andet låses for dem af en "restrictive" politik på alle øvrige tabeller.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'user', 'support'));

create or replace function public.is_support()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'support');
$$;

-- Specialisterne, der henvender sig (fast liste, så navnene altid staves ens).
create table if not exists public.inquiry_specialists (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) > 0),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index if not exists inquiry_specialists_name_key on public.inquiry_specialists (lower(btrim(name)));

-- Henvendelser. Kategori: A = burde vide det, B = svær (evt. undervisning), C = teknisk fejl.
create table if not exists public.inquiries (
  id            uuid primary key default gen_random_uuid(),
  inquiry_date  date not null default current_date,
  specialist_id uuid not null references public.inquiry_specialists(id) on delete restrict,
  category      text not null check (category in ('A', 'B', 'C')),
  site_id       uuid references public.sites(id) on delete set null,
  note          text not null default '',
  minutes       int check (minutes is null or (minutes >= 0 and minutes <= 1440)),
  handled_by    uuid references public.profiles(id) on delete set null,
  created_by    uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists inquiries_date_idx on public.inquiries (inquiry_date);
create index if not exists inquiries_created_by_idx on public.inquiries (created_by);

alter table public.inquiry_specialists enable row level security;
alter table public.inquiries enable row level security;

drop policy if exists "inquiry_specialists_select" on public.inquiry_specialists;
drop policy if exists "inquiry_specialists_write" on public.inquiry_specialists;
create policy "inquiry_specialists_select" on public.inquiry_specialists for select to authenticated using (true);
create policy "inquiry_specialists_write" on public.inquiry_specialists for all to authenticated
  using (not public.is_support()) with check (not public.is_support());

drop policy if exists "inquiries_select" on public.inquiries;
drop policy if exists "inquiries_insert" on public.inquiries;
drop policy if exists "inquiries_update" on public.inquiries;
drop policy if exists "inquiries_delete" on public.inquiries;
create policy "inquiries_select" on public.inquiries for select to authenticated
  using (not public.is_support() or created_by = auth.uid());
create policy "inquiries_insert" on public.inquiries for insert to authenticated
  with check (created_by = auth.uid());
create policy "inquiries_update" on public.inquiries for update to authenticated
  using (not public.is_support() or created_by = auth.uid())
  with check (not public.is_support() or created_by = auth.uid());
create policy "inquiries_delete" on public.inquiries for delete to authenticated
  using (not public.is_support() or created_by = auth.uid());

-- Support må ikke læse sites-tabellen, men skal kunne vælge et site ved registrering.
create or replace function public.inquiry_site_options()
returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select s.id, s.name from public.sites s order by s.name;
$$;

-- Lås support ude af alle andre tabeller. Kør igen, hvis der senere kommer nye tabeller.
create or replace function public.lock_out_support()
returns void
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('profiles', 'inquiries', 'inquiry_specialists')
  loop
    execute format('drop policy if exists "block_support" on public.%I', t);
    execute format('create policy "block_support" on public.%I as restrictive for all to authenticated using (not public.is_support())', t);
  end loop;
end $$;
select public.lock_out_support();

-- Profiler: support ser kun sig selv (de øvrige ser alle).
drop policy if exists "profiles_block_support" on public.profiles;
create policy "profiles_block_support" on public.profiles as restrictive for select to authenticated
  using (not public.is_support() or id = auth.uid());

do $$
begin
  alter publication supabase_realtime add table public.inquiries;
exception when others then
  raise notice 'Realtime for inquiries kunne ikke slås til (kan ignoreres): %', sqlerrm;
end $$;
