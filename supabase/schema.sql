-- =====================================================================
-- WMS Site-tjekliste: databaseskema til Supabase
-- Kør hele filen i Supabase → SQL Editor (én gang).
-- =====================================================================

-- ---------- Tabeller -------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  name        text not null,
  role        text not null default 'user' check (role in ('admin', 'user', 'support')),
  created_at  timestamptz not null default now()
);

create table public.sections (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  position    int  not null default 0,
  created_at  timestamptz not null default now()
);

create table public.tasks (
  id          uuid primary key default gen_random_uuid(),
  section_id  uuid not null references public.sections(id) on delete cascade,
  title       text not null,
  description text not null default '',
  environments text not null default 'both' check (environments in ('both', 'test', 'prod')),
  position    int  not null default 0,
  created_at  timestamptz not null default now()
);

create table public.subtasks (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks(id) on delete cascade,
  title       text not null,
  description text not null default '',
  position    int  not null default 0,
  created_at  timestamptz not null default now()
);

create table public.sites (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  responsible_id uuid references public.profiles(id) on delete set null,
  deadline       date,
  already_live   boolean not null default false, -- sitet var live, før det blev oprettet her
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now()
);

-- Ekstra opgaver, der kun gælder ét site (ud over standardlisten).
create table public.site_tasks (
  id           uuid primary key default gen_random_uuid(),
  site_id      uuid not null references public.sites(id) on delete cascade,
  title        text not null,
  description  text not null default '',
  -- Hvor opgaven gælder: begge miljøer, kun test eller kun produktion
  environments text not null default 'both' check (environments in ('both', 'test', 'prod')),
  position     int  not null default 0,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index site_tasks_site_idx on public.site_tasks (site_id);

-- Én række pr. afkrydset (done) eller irrelevant (na) trin.
-- Mangler der en række, er trinnet åbent.
-- Præcis én af task_id (opgave uden underopgaver), subtask_id (underopgave)
-- eller site_task_id (ekstra opgave på sitet) er udfyldt.
create table public.site_progress (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.sites(id) on delete cascade,
  environment text not null check (environment in ('test', 'prod')),
  task_id     uuid references public.tasks(id) on delete cascade,
  subtask_id  uuid references public.subtasks(id) on delete cascade,
  site_task_id uuid references public.site_tasks(id) on delete cascade,
  status      text not null check (status in ('done', 'na')),
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now(),
  constraint site_progress_one_target check (num_nonnulls(task_id, subtask_id, site_task_id) = 1),
  unique (site_id, environment, task_id),
  unique (site_id, environment, subtask_id),
  constraint site_progress_site_task_uq unique (site_id, environment, site_task_id)
);
create index site_progress_site_idx on public.site_progress (site_id);

-- ---------- Tildeling ----------
-- Tildeling: hvem der har en opgave på et site, pr. miljø (som afkrydsningerne).
create table if not exists public.site_assignments (
  id           uuid primary key default gen_random_uuid(),
  site_id      uuid not null references public.sites(id) on delete cascade,
  environment  text not null check (environment in ('test', 'prod')),
  task_id      uuid references public.tasks(id) on delete cascade,
  subtask_id   uuid references public.subtasks(id) on delete cascade,
  site_task_id uuid references public.site_tasks(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  assigned_by  uuid references public.profiles(id) on delete set null,
  assigned_at  timestamptz not null default now(),
  constraint site_assignments_one_target check (num_nonnulls(task_id, subtask_id, site_task_id) = 1),
  constraint site_assignments_task_uq unique (site_id, environment, task_id),
  constraint site_assignments_subtask_uq unique (site_id, environment, subtask_id),
  constraint site_assignments_site_task_uq unique (site_id, environment, site_task_id)
);
create index if not exists site_assignments_site_idx on public.site_assignments (site_id);

alter table public.site_assignments enable row level security;
drop policy if exists "assignments_select" on public.site_assignments;
drop policy if exists "assignments_insert" on public.site_assignments;
drop policy if exists "assignments_update" on public.site_assignments;
drop policy if exists "assignments_delete" on public.site_assignments;
create policy "assignments_select" on public.site_assignments for select to authenticated using (true);
create policy "assignments_insert" on public.site_assignments for insert to authenticated with check (assigned_by = auth.uid());
create policy "assignments_update" on public.site_assignments for update to authenticated using (true) with check (assigned_by = auth.uid());
create policy "assignments_delete" on public.site_assignments for delete to authenticated using (true);

-- Kommentarer: på site (alle tre mål tomme), på opgave, underopgave eller ekstra opgave.
create table public.comments (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.sites(id) on delete cascade,
  environment text check (environment in ('test', 'prod')),
  task_id     uuid references public.tasks(id) on delete cascade,
  subtask_id  uuid references public.subtasks(id) on delete cascade,
  site_task_id uuid references public.site_tasks(id) on delete cascade,
  author_id   uuid references public.profiles(id) on delete set null,
  body        text not null check (length(trim(body)) > 0),
  created_at  timestamptz not null default now(),
  constraint comments_one_target check (num_nonnulls(task_id, subtask_id, site_task_id) <= 1)
);
create index comments_site_idx on public.comments (site_id);

-- ---------- Hjælpefunktioner ----------------------------------------

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_role()
returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Opret profil automatisk, når en bruger oprettes (invitation eller manuelt).
-- Den allerførste bruger bliver administrator.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1)),
    case when exists (select 1 from public.profiles) then 'user' else 'admin' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Row Level Security --------------------------------------

alter table public.profiles      enable row level security;
alter table public.sections      enable row level security;
alter table public.tasks         enable row level security;
alter table public.subtasks      enable row level security;
alter table public.sites         enable row level security;
alter table public.site_tasks    enable row level security;
alter table public.site_progress enable row level security;
alter table public.comments      enable row level security;

-- Profiler: alle loggede brugere kan se dem. Man kan rette sit eget navn,
-- men kun administratorer kan ændre roller.
create policy "profiles_select" on public.profiles
  for select to authenticated using (true);
create policy "profiles_update" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (public.is_admin() or (id = auth.uid() and role = public.my_role()));

-- Opgavelisten: alle kan læse, kun administratorer kan ændre.
create policy "sections_select" on public.sections for select to authenticated using (true);
create policy "sections_admin"  on public.sections for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "tasks_select" on public.tasks for select to authenticated using (true);
create policy "tasks_admin"  on public.tasks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "subtasks_select" on public.subtasks for select to authenticated using (true);
create policy "subtasks_admin"  on public.subtasks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Sites: alle loggede brugere kan oprette og rette. Sletning: administrator eller opretter.
create policy "sites_select" on public.sites for select to authenticated using (true);
create policy "sites_insert" on public.sites for insert to authenticated
  with check (created_by = auth.uid());
create policy "sites_update" on public.sites for update to authenticated
  using (true) with check (true);
create policy "sites_delete" on public.sites for delete to authenticated
  using (public.is_admin() or created_by = auth.uid());

-- Ekstra opgaver pr. site: alle loggede brugere kan læse, oprette, rette og slette.
create policy "site_tasks_select" on public.site_tasks for select to authenticated using (true);
create policy "site_tasks_insert" on public.site_tasks for insert to authenticated
  with check (created_by = auth.uid());
create policy "site_tasks_update" on public.site_tasks for update to authenticated
  using (true) with check (true);
create policy "site_tasks_delete" on public.site_tasks for delete to authenticated using (true);

-- Afkrydsninger: alle loggede brugere.
create policy "progress_select" on public.site_progress for select to authenticated using (true);
create policy "progress_insert" on public.site_progress for insert to authenticated
  with check (updated_by = auth.uid());
create policy "progress_update" on public.site_progress for update to authenticated
  using (true) with check (updated_by = auth.uid());
create policy "progress_delete" on public.site_progress for delete to authenticated using (true);

-- Kommentarer: alle kan læse og skrive; man kan slette sine egne (administrator alle).
create policy "comments_select" on public.comments for select to authenticated using (true);
create policy "comments_insert" on public.comments for insert to authenticated
  with check (author_id = auth.uid());
create policy "comments_delete" on public.comments for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

-- ---------- Go-live ----------
-- Standardhandlinger (oprettes af administratorer), ét go-live pr. site med tidsstempler pr. handling.

create table if not exists public.golive_actions (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text not null default '',
  -- true = kører sideløbende (kan startes og afsluttes uafhængigt af rækkefølgen)
  parallel    boolean not null default false,
  position    int  not null default 0,
  kind        text not null default 'golive' check (kind in ('technical', 'golive')),
  created_at  timestamptz not null default now()
);

create table if not exists public.golive_runs (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.sites(id) on delete cascade,
  kind        text not null default 'golive' check (kind in ('technical', 'golive')),
  started_at  timestamptz not null default now(),
  started_by  uuid references public.profiles(id) on delete set null,
  finished_at timestamptz,
  constraint golive_runs_site_kind_key unique (site_id, kind)
);

-- Hvert go-live får sin egen kopi af handlingerne (titel, rækkefølge, sideløbende),
-- så senere ændringer på handlingslisten ikke ændrer en historisk måling.
create table if not exists public.golive_steps (
  id          uuid primary key default gen_random_uuid(),
  site_id     uuid not null references public.sites(id) on delete cascade,
  kind        text not null default 'golive' check (kind in ('technical', 'golive')),
  action_id   uuid references public.golive_actions(id) on delete set null,
  title       text not null,
  description text not null default '',
  position    int  not null default 0,
  parallel    boolean not null default false,
  started_at  timestamptz,
  started_by  uuid references public.profiles(id) on delete set null,
  finished_at timestamptz,
  finished_by uuid references public.profiles(id) on delete set null
);
create index if not exists golive_steps_site_idx on public.golive_steps (site_id);
create index if not exists golive_steps_site_kind_idx on public.golive_steps (site_id, kind);

create table if not exists public.golive_comments (
  id         uuid primary key default gen_random_uuid(),
  site_id    uuid not null references public.sites(id) on delete cascade,
  kind       text not null default 'golive' check (kind in ('technical', 'golive')),
  body       text not null check (length(btrim(body)) > 0),
  author_id  uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists golive_comments_site_idx on public.golive_comments (site_id);
create index if not exists golive_comments_site_kind_idx on public.golive_comments (site_id, kind);

alter table public.golive_actions  enable row level security;
alter table public.golive_runs     enable row level security;
alter table public.golive_steps    enable row level security;
alter table public.golive_comments enable row level security;

drop policy if exists "golive_actions_select" on public.golive_actions;
drop policy if exists "golive_actions_admin"  on public.golive_actions;
create policy "golive_actions_select" on public.golive_actions for select to authenticated using (true);
create policy "golive_actions_admin"  on public.golive_actions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "golive_runs_select" on public.golive_runs;
drop policy if exists "golive_runs_insert" on public.golive_runs;
drop policy if exists "golive_runs_update" on public.golive_runs;
drop policy if exists "golive_runs_delete" on public.golive_runs;
create policy "golive_runs_select" on public.golive_runs for select to authenticated using (true);
create policy "golive_runs_insert" on public.golive_runs for insert to authenticated with check (true);
create policy "golive_runs_update" on public.golive_runs for update to authenticated using (true) with check (true);
create policy "golive_runs_delete" on public.golive_runs for delete to authenticated using (true);

drop policy if exists "golive_steps_select" on public.golive_steps;
drop policy if exists "golive_steps_insert" on public.golive_steps;
drop policy if exists "golive_steps_update" on public.golive_steps;
drop policy if exists "golive_steps_delete" on public.golive_steps;
create policy "golive_steps_select" on public.golive_steps for select to authenticated using (true);
create policy "golive_steps_insert" on public.golive_steps for insert to authenticated with check (true);
create policy "golive_steps_update" on public.golive_steps for update to authenticated using (true) with check (true);
create policy "golive_steps_delete" on public.golive_steps for delete to authenticated using (true);

drop policy if exists "golive_comments_select" on public.golive_comments;
drop policy if exists "golive_comments_insert" on public.golive_comments;
drop policy if exists "golive_comments_delete" on public.golive_comments;
create policy "golive_comments_select" on public.golive_comments for select to authenticated using (true);
create policy "golive_comments_insert" on public.golive_comments for insert to authenticated
  with check (author_id = auth.uid());
create policy "golive_comments_delete" on public.golive_comments for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

-- ---------- Spørgsmål efter go-live ----------
-- Spørgsmål fra brugerne på et site efter go-live, løsningen og en handling, der kan forhindre det næste gang.

create table if not exists public.golive_issues (
  id              uuid primary key default gen_random_uuid(),
  site_id         uuid not null references public.sites(id) on delete cascade,
  question        text not null check (length(btrim(question)) > 0),
  asked_by        text not null default '',          -- hvem på sitet, der spurgte (fri tekst)
  answer          text not null default '',          -- løsningen
  prevention      text not null default '',          -- handling, så vi undgår det næste gang
  prevention_done boolean not null default false,
  status          text not null default 'open' check (status in ('open', 'solved')),
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  solved_at       timestamptz
);
create index if not exists golive_issues_site_idx on public.golive_issues (site_id);

alter table public.golive_issues enable row level security;

drop policy if exists "golive_issues_select" on public.golive_issues;
drop policy if exists "golive_issues_insert" on public.golive_issues;
drop policy if exists "golive_issues_update" on public.golive_issues;
drop policy if exists "golive_issues_delete" on public.golive_issues;
create policy "golive_issues_select" on public.golive_issues for select to authenticated using (true);
create policy "golive_issues_insert" on public.golive_issues for insert to authenticated
  with check (created_by = auth.uid());
create policy "golive_issues_update" on public.golive_issues for update to authenticated using (true) with check (true);
create policy "golive_issues_delete" on public.golive_issues for delete to authenticated using (true);

-- ---------- Nye opgaver afkrydses automatisk på sites, der allerede er live ----------
-- Et site er live, hvis det er markeret "allerede live", eller hvis dets go-live er afsluttet.
-- Opretter en administrator en ny opgave (eller underopgave) bagefter, sættes den til "færdig"
-- på de sites i de miljøer, opgaven gælder for. Stemplet viser administratoren.
create or replace function public.is_live_site(p_site uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sites s where s.id = p_site and s.already_live)
      or exists (select 1 from public.golive_runs r
                 where r.site_id = p_site and r.kind = 'golive' and r.finished_at is not null);
$$;

create or replace function public.autocheck_new_task()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.site_progress (site_id, environment, task_id, status, updated_by)
  select s.id, e.env, new.id, 'done', auth.uid()
  from public.sites s
  cross join (values ('test'), ('prod')) as e(env)
  where public.is_live_site(s.id)
    and (new.environments = 'both' or new.environments = e.env)
  on conflict do nothing;
  return new;
end $$;

create or replace function public.autocheck_new_subtask()
returns trigger language plpgsql security definer set search_path = public as $$
declare parent_env text;
begin
  select environments into parent_env from public.tasks where id = new.task_id;
  insert into public.site_progress (site_id, environment, subtask_id, status, updated_by)
  select s.id, e.env, new.id, 'done', auth.uid()
  from public.sites s
  cross join (values ('test'), ('prod')) as e(env)
  where public.is_live_site(s.id)
    and (coalesce(parent_env, 'both') = 'both' or parent_env = e.env)
  on conflict do nothing;
  return new;
end $$;

drop trigger if exists autocheck_new_task on public.tasks;
create trigger autocheck_new_task after insert on public.tasks
  for each row execute function public.autocheck_new_task();
drop trigger if exists autocheck_new_subtask on public.subtasks;
create trigger autocheck_new_subtask after insert on public.subtasks
  for each row execute function public.autocheck_new_subtask();

-- ---------- Realtime (live opdatering når en kollega krydser af) -----

do $$
begin
  alter publication supabase_realtime add table public.site_progress;
  alter publication supabase_realtime add table public.comments;
  alter publication supabase_realtime add table public.sites;
  alter publication supabase_realtime add table public.site_tasks;
exception when others then
  raise notice 'Realtime-publikation kunne ikke opdateres (kan ignoreres): %', sqlerrm;
end $$;

-- Live opdatering af go-live (flere kan arbejde samtidigt)
do $$
declare t text;
begin
  foreach t in array array['golive_runs', 'golive_steps', 'golive_comments'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then
      raise notice 'Realtime for % kunne ikke slås til (kan ignoreres): %', t, sqlerrm;
    end;
  end loop;
end $$;

-- Live opdatering af spørgsmål efter go-live
do $$
begin
  alter publication supabase_realtime add table public.golive_issues;
exception when others then
  raise notice 'Realtime for golive_issues kunne ikke slås til (kan ignoreres): %', sqlerrm;
end $$;

-- Live opdatering af tildelinger
do $$
begin
  alter publication supabase_realtime add table public.site_assignments;
exception when others then
  raise notice 'Realtime for site_assignments kunne ikke slås til (kan ignoreres): %', sqlerrm;
end $$;
-- ---------- Egne opgaver under "Mine opgaver" ----------
-- Custom opgaver, som en bruger selv opretter, med sværhedsgrad. Alle kan se dem,
-- men kun ejeren kan oprette, ændre og slette sine egne.
create table if not exists public.personal_tasks (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  title       text not null check (length(btrim(title)) > 0),
  difficulty  text not null default 'mellem' check (difficulty in ('let', 'mellem', 'svaer')),
  done        boolean not null default false,
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists personal_tasks_owner_idx on public.personal_tasks (owner_id);

alter table public.personal_tasks enable row level security;
drop policy if exists "personal_tasks_select" on public.personal_tasks;
drop policy if exists "personal_tasks_insert" on public.personal_tasks;
drop policy if exists "personal_tasks_update" on public.personal_tasks;
drop policy if exists "personal_tasks_delete" on public.personal_tasks;
create policy "personal_tasks_select" on public.personal_tasks for select to authenticated using (true);
create policy "personal_tasks_insert" on public.personal_tasks for insert to authenticated with check (owner_id = auth.uid());
create policy "personal_tasks_update" on public.personal_tasks for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "personal_tasks_delete" on public.personal_tasks for delete to authenticated using (owner_id = auth.uid());

do $$
begin
  alter publication supabase_realtime add table public.personal_tasks;
exception when others then
  raise notice 'Realtime for personal_tasks kunne ikke slås til (kan ignoreres): %', sqlerrm;
end $$;
-- ---------- Egne opgaver: valgfrit site og kommentarer ----------
-- Egne opgaver kan knyttes til et site (valgfrit), og alle kan kommentere dem.
alter table public.personal_tasks
  add column if not exists site_id uuid references public.sites(id) on delete set null;
create index if not exists personal_tasks_site_idx on public.personal_tasks (site_id);

create table if not exists public.personal_task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.personal_tasks(id) on delete cascade,
  author_id   uuid references public.profiles(id) on delete set null,
  body        text not null check (length(btrim(body)) > 0),
  created_at  timestamptz not null default now()
);
create index if not exists personal_task_comments_task_idx on public.personal_task_comments (task_id);

alter table public.personal_task_comments enable row level security;
drop policy if exists "personal_task_comments_select" on public.personal_task_comments;
drop policy if exists "personal_task_comments_insert" on public.personal_task_comments;
drop policy if exists "personal_task_comments_delete" on public.personal_task_comments;
create policy "personal_task_comments_select" on public.personal_task_comments for select to authenticated using (true);
create policy "personal_task_comments_insert" on public.personal_task_comments for insert to authenticated
  with check (author_id = auth.uid());
create policy "personal_task_comments_delete" on public.personal_task_comments for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

do $$
begin
  alter publication supabase_realtime add table public.personal_task_comments;
exception when others then
  raise notice 'Realtime for personal_task_comments kunne ikke slås til (kan ignoreres): %', sqlerrm;
end $$;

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
