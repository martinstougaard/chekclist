-- 010: valgfrit site og kommentarer på egne opgaver (idempotent)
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
