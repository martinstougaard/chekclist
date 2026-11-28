-- =====================================================================
-- Opdatering 007: Test/produktion pr. standardopgave og tildeling af opgaver
--
-- Kør hele filen i Supabase → SQL Editor (én gang, på den database der
-- allerede kører). Den er sikker at køre igen. Alle eksisterende opgaver
-- får "begge" (test og produktion), så intet ændrer sig, før du ændrer det.
-- Nye installationer skal ikke bruge den: der indeholder schema.sql allerede alt.
-- =====================================================================

-- Hvor en standardopgave gælder: begge miljøer (standard), kun test eller kun produktion.
-- Underopgaver følger deres opgave.
alter table public.tasks add column if not exists environments text not null default 'both';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_environments_check' and conrelid = 'public.tasks'::regclass) then
    alter table public.tasks add constraint tasks_environments_check check (environments in ('both', 'test', 'prod'));
  end if;
end $$;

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

-- Live opdatering af tildelinger
do $$
begin
  alter publication supabase_realtime add table public.site_assignments;
exception when others then
  raise notice 'Realtime for site_assignments kunne ikke slås til (kan ignoreres): %', sqlerrm;
end $$;
