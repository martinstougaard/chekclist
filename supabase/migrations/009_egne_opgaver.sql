-- 009: egne opgaver med sværhedsgrad under Mine opgaver (idempotent)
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
