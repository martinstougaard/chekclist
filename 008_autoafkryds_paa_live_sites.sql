-- 008: nye opgaver afkrydses automatisk på live sites (idempotent)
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
