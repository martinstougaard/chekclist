// Alle kald til databasen samlet ét sted.
import { supabase } from './supabase';

function check({ data, error }) {
  if (error) throw error;
  return data;
}

/** Supabase returnerer højst 1000 rækker pr. kald – hent alle sider. */
async function fetchAll(makeQuery) {
  const pageSize = 1000;
  const all = [];
  for (let from = 0; ; from += pageSize) {
    const page = check(await makeQuery().range(from, from + pageSize - 1));
    all.push(...page);
    if (page.length < pageSize) return all;
  }
}

// ---------- Profiler ----------
export const loadProfiles = async () =>
  check(await supabase.from('profiles').select('*').order('name'));

export const updateProfile = async (id, patch) =>
  check(await supabase.from('profiles').update(patch).eq('id', id));

// ---------- Opgavelisten ----------
export async function loadStructure() {
  const [sections, tasks, subtasks] = await Promise.all([
    supabase.from('sections').select('*').order('position'),
    supabase.from('tasks').select('*').order('position'),
    supabase.from('subtasks').select('*').order('position'),
  ]);
  return { sections: check(sections), tasks: check(tasks), subtasks: check(subtasks) };
}

/** table: 'sections' | 'tasks' | 'subtasks' */
export const insertRow = async (table, values) =>
  check(await supabase.from(table).insert(values).select().single());

export const updateRow = async (table, id, patch) =>
  check(await supabase.from(table).update(patch).eq('id', id));

export const deleteRow = async (table, id) =>
  check(await supabase.from(table).delete().eq('id', id));

// ---------- Sites ----------
export const loadSites = async () =>
  check(await supabase.from('sites').select('*').order('created_at', { ascending: false }));

export const loadSite = async (id) =>
  check(await supabase.from('sites').select('*').eq('id', id).maybeSingle());

export const createSite = async (values) =>
  check(await supabase.from('sites').insert(values).select().single());

export const updateSite = async (id, patch) =>
  check(await supabase.from('sites').update(patch).eq('id', id));

export const deleteSite = async (id) =>
  check(await supabase.from('sites').delete().eq('id', id));

// ---------- Afkrydsninger ----------
const PROGRESS_COLUMNS = 'site_id,environment,task_id,subtask_id,site_task_id,status,updated_by,updated_at';

/** Alle afkrydsninger (til forsiden) eller for ét site. */
export const loadProgress = async (siteId = null) =>
  fetchAll(() => {
    let q = supabase.from('site_progress').select(PROGRESS_COLUMNS).order('id');
    if (siteId) q = q.eq('site_id', siteId);
    return q;
  });

/** Hvilken kolonne i site_progress et trin peger på: opgave, underopgave eller ekstra opgave. */
const STEP_COLUMN = { t: 'task_id', s: 'subtask_id', x: 'site_task_id' };

/**
 * Sæt status for en række trin.
 * steps: [{ kind: 't' | 's' | 'x', id }], status: 'done' | 'na' | null (null = åbent igen)
 */
export async function setStatus(siteId, env, steps, status, userId) {
  const stamp = new Date().toISOString();
  for (const kind of Object.keys(STEP_COLUMN)) {
    const ids = steps.filter((s) => s.kind === kind).map((s) => s.id);
    if (ids.length === 0) continue;
    const column = STEP_COLUMN[kind];
    if (!status) {
      check(
        await supabase
          .from('site_progress').delete()
          .eq('site_id', siteId).eq('environment', env).in(column, ids)
      );
    } else {
      const rows = ids.map((id) => ({
        site_id: siteId, environment: env, status, updated_by: userId, updated_at: stamp, [column]: id,
      }));
      check(
        await supabase
          .from('site_progress')
          .upsert(rows, { onConflict: `site_id,environment,${column}` })
      );
    }
  }
}

// ---------- Tildeling af opgaver ----------
const ASSIGN_COLUMNS = 'site_id,environment,task_id,subtask_id,site_task_id,user_id';

export const loadAssignments = async (siteId) =>
  fetchAll(() => supabase.from('site_assignments').select(ASSIGN_COLUMNS).eq('site_id', siteId).order('id'));

/** Alle trin tildelt én bruger, på tværs af sites. */
export const loadAssignmentsForUser = async (userId) =>
  fetchAll(() => supabase.from('site_assignments').select(ASSIGN_COLUMNS).eq('user_id', userId).order('id'));

/** Afkrydsninger og ekstra opgaver for et udvalg af sites (bruges til "Mine opgaver"). */
export async function loadForSites(siteIds) {
  if (siteIds.length === 0) return { progress: [], siteTasks: [] };
  const [progress, siteTasks] = await Promise.all([
    fetchAll(() => supabase.from('site_progress').select(PROGRESS_COLUMNS).in('site_id', siteIds).order('id')),
    fetchAll(() => supabase.from('site_tasks').select('*').in('site_id', siteIds).order('id')),
  ]);
  return { progress, siteTasks };
}

/** Tildel en række trin til en bruger (userId) eller fjern tildelingen (null). Samme trin-format som setStatus. */
export async function setAssignment(siteId, env, steps, userId, assignedBy) {
  for (const kind of Object.keys(STEP_COLUMN)) {
    const ids = steps.filter((s) => s.kind === kind).map((s) => s.id);
    if (ids.length === 0) continue;
    const column = STEP_COLUMN[kind];
    if (!userId) {
      check(
        await supabase.from('site_assignments').delete()
          .eq('site_id', siteId).eq('environment', env).in(column, ids)
      );
    } else {
      const rows = ids.map((id) => ({
        site_id: siteId, environment: env, user_id: userId, assigned_by: assignedBy, [column]: id,
      }));
      check(
        await supabase.from('site_assignments').upsert(rows, { onConflict: `site_id,environment,${column}` })
      );
    }
  }
}

// ---------- Ekstra opgaver pr. site ----------
export const loadSiteTasks = async (siteId) =>
  fetchAll(() =>
    supabase.from('site_tasks').select('*').eq('site_id', siteId).order('position').order('id')
  );

/** Alle sites' ekstra opgaver (til forsiden). */
export const loadAllSiteTasks = async () =>
  fetchAll(() => supabase.from('site_tasks').select('*').order('id'));

export const createSiteTask = async (values) =>
  check(await supabase.from('site_tasks').insert(values).select().single());

export const updateSiteTask = async (id, patch) =>
  check(await supabase.from('site_tasks').update(patch).eq('id', id));

export const deleteSiteTask = async (id) =>
  check(await supabase.from('site_tasks').delete().eq('id', id));

// ---------- Kommentarer ----------
export const loadComments = async (siteId) =>
  fetchAll(() =>
    supabase.from('comments').select('*').eq('site_id', siteId).order('created_at').order('id')
  );

export const addComment = async (values) =>
  check(await supabase.from('comments').insert(values).select().single());

export const deleteComment = async (id) =>
  check(await supabase.from('comments').delete().eq('id', id));

// ---------- Go-live og Technical go-live ----------
// kind: 'golive' | 'technical'. Handlingerne (golive_actions) redigeres med insertRow/updateRow/deleteRow.
export const loadGoLiveActions = async (kind = 'golive') =>
  check(await supabase.from('golive_actions').select('*').eq('kind', kind).order('position').order('id'));

export const loadGoLiveRun = async (siteId, kind = 'golive') =>
  check(await supabase.from('golive_runs').select('*').eq('site_id', siteId).eq('kind', kind).maybeSingle());

/** Begge forløb for et site (technical og go-live). */
export const loadGoLiveRuns = async (siteId) =>
  check(await supabase.from('golive_runs').select('*').eq('site_id', siteId));

export const loadGoLiveSteps = async (siteId, kind = 'golive') =>
  check(await supabase.from('golive_steps').select('*').eq('site_id', siteId).eq('kind', kind).order('position').order('id'));

export const loadGoLiveComments = async (siteId, kind = 'golive') =>
  check(await supabase.from('golive_comments').select('*').eq('site_id', siteId).eq('kind', kind).order('created_at').order('id'));

/** Opretter forløbet og kopierer handlingerne ind som trin. rows kommer fra startPlan(). */
export async function startGoLive(siteId, userId, startedAt, rows, kind = 'golive') {
  check(await supabase.from('golive_runs').insert({ site_id: siteId, kind, started_by: userId, started_at: startedAt }));
  check(await supabase.from('golive_steps').insert(rows.map((r) => ({ ...r, site_id: siteId, kind }))));
}

/** updates: [{ id, patch }] */
export async function updateGoLiveSteps(updates) {
  for (const u of updates) {
    check(await supabase.from('golive_steps').update(u.patch).eq('id', u.id));
  }
}

export const setGoLiveFinished = async (siteId, finishedAt, kind = 'golive') =>
  check(await supabase.from('golive_runs').update({ finished_at: finishedAt }).eq('site_id', siteId).eq('kind', kind));

/** Nulstiller forløbet for sitet (kommentarerne bevares). */
export async function resetGoLive(siteId, kind = 'golive') {
  check(await supabase.from('golive_steps').delete().eq('site_id', siteId).eq('kind', kind));
  check(await supabase.from('golive_runs').delete().eq('site_id', siteId).eq('kind', kind));
}

export const addGoLiveComment = async (values) =>
  check(await supabase.from('golive_comments').insert(values).select().single());

export const deleteGoLiveComment = async (id) =>
  check(await supabase.from('golive_comments').delete().eq('id', id));

/** Alt til statistiksiden. Technical go-live indgår ikke i statistikken. */
export async function loadGoLiveOverview() {
  const [runs, steps, sites] = await Promise.all([
    fetchAll(() => supabase.from('golive_runs').select('*').eq('kind', 'golive').order('id')),
    fetchAll(() => supabase.from('golive_steps').select('*').eq('kind', 'golive').order('id')),
    supabase.from('sites').select('id,name'),
  ]);
  return { runs, steps, sites: check(sites) };
}

export const loadAllOpenIssueSites = async () =>
  fetchAll(() => supabase.from('golive_issues').select('id,site_id').eq('status', 'open').order('id'));

export const loadAllGoLiveRuns = async () =>
  fetchAll(() => supabase.from('golive_runs').select('*').order('id'));

// ---------- Spørgsmål efter go-live ----------
export const loadIssues = async (siteId) =>
  check(await supabase.from('golive_issues').select('*').eq('site_id', siteId).order('created_at').order('id'));

export const loadAllIssues = async () =>
  fetchAll(() => supabase.from('golive_issues').select('*').order('created_at').order('id'));

export const createIssue = async (values) =>
  check(await supabase.from('golive_issues').insert(values).select().single());

export const updateIssue = async (id, patch) =>
  check(await supabase.from('golive_issues').update(patch).eq('id', id));

export const deleteIssue = async (id) =>
  check(await supabase.from('golive_issues').delete().eq('id', id));

// ---------- Brugeradministration (Netlify-funktion) ----------
export async function callAdmin(payload) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  let res;
  try {
    res = await fetch('/.netlify/functions/admin-users', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Kunne ikke nå serveren. Brugeradministration virker kun på det udgivne site (eller med `netlify dev`).');
  }
  if (res.status === 404) {
    throw new Error('Brugeradministration er ikke tilgængelig her. Den virker kun på det udgivne Netlify-site (eller lokalt med `netlify dev`).');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (!body.error && res.status >= 500) {
      throw new Error(`Serverfunktionen svarede ikke (fejl ${res.status}). Se Netlify → Logs → Functions → admin-users for årsagen, og tjek at miljøvariablerne SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY er sat.`);
    }
    throw new Error(body.error || `Fejl (${res.status})`);
  }
  return body;
}

// ---------- Egne opgaver (Mine opgaver) ----------
export const loadPersonalTasks = async () =>
  fetchAll(() => supabase.from('personal_tasks').select('*').order('created_at'));

export const addPersonalTask = async (ownerId, title, difficulty, siteId = null) =>
  check(await supabase.from('personal_tasks').insert({ owner_id: ownerId, title, difficulty, site_id: siteId || null }));

export const updatePersonalTask = async (id, patch) =>
  check(await supabase.from('personal_tasks').update(patch).eq('id', id));

export const deletePersonalTask = async (id) =>
  check(await supabase.from('personal_tasks').delete().eq('id', id));

export const loadPersonalTaskComments = async () =>
  fetchAll(() => supabase.from('personal_task_comments').select('*').order('created_at').order('id'));

export const addPersonalTaskComment = async (values) =>
  check(await supabase.from('personal_task_comments').insert(values));

export const deletePersonalTaskComment = async (id) =>
  check(await supabase.from('personal_task_comments').delete().eq('id', id));

// ---------- Henvendelser ----------
export const loadInquiries = async () =>
  fetchAll(() => supabase.from('inquiries').select('*').order('inquiry_date', { ascending: false }).order('created_at', { ascending: false }));

export const addInquiry = async (values) => check(await supabase.from('inquiries').insert(values));

export const updateInquiry = async (id, patch) => check(await supabase.from('inquiries').update(patch).eq('id', id));

export const deleteInquiry = async (id) => check(await supabase.from('inquiries').delete().eq('id', id));

export const loadSpecialists = async () =>
  check(await supabase.from('inquiry_specialists').select('*').order('name'));

export const addSpecialist = async (name) => check(await supabase.from('inquiry_specialists').insert({ name: name.trim() }));

export const updateSpecialist = async (id, patch) =>
  check(await supabase.from('inquiry_specialists').update(patch).eq('id', id));

export const deleteSpecialist = async (id) => check(await supabase.from('inquiry_specialists').delete().eq('id', id));

/** Sitenavne til valg ved registrering. Virker også for rollen Support (som ikke må læse sites). */
export const loadSiteOptions = async () => check(await supabase.rpc('inquiry_site_options'));
