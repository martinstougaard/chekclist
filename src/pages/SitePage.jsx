import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import * as api from '../lib/api';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import {
  ENVS,
  ENV_LABEL,
  appliesTo,
  buildTree,
  finish,
  indexProgress,
  rawSectionStats,
  siteStats,
  stepKey,
  overallState,
  canCompleteParent,
  indexStamps,
  taskSteps,
  withSiteTasks,
  indexAssignments,
  assigneeOf,
  assignedTo,
} from '../lib/progress';
import { daysUntil, formatDate, formatDateTime } from '../lib/format';
import ProgressBar from '../components/ProgressBar';
import Modal from '../components/Modal';
import SiteForm from '../components/SiteForm';
import Comments, { Linkified } from '../components/Comments';
import { IssueCard, IssueForm } from '../components/Issues';

const TABS = ['test', 'prod', 'kommentarer', 'spoergsmaal'];

/** To knapper: ✓ (færdig) og – (ikke relevant). Klik på den aktive nulstiller. */
function StatusControl({ state, derived, onDone, onNa, label, doneDisabled }) {
  return (
    <span className={`status-ctl state-${state}`} role="group" aria-label={`Status for ${label}`}>
      <button
        type="button"
        className={`status-btn status-done${state === 'done' ? ' on' : ''}`}
        onClick={onDone}
        disabled={doneDisabled && state !== 'done'}
        aria-pressed={state === 'done'}
        title={
          state === 'done'
            ? 'Udført – klik for at åbne igen'
            : doneDisabled
              ? 'Alle underopgaver skal være afkrydset (✓ eller –), før opgaven kan markeres som udført'
              : derived
                ? 'Markér hele opgaven som udført'
                : 'Markér som udført'
        }
      >
        ✓
      </button>
      <button
        type="button"
        className={`status-btn status-na${state === 'na' ? ' on' : ''}`}
        onClick={onNa}
        aria-pressed={state === 'na'}
        title={state === 'na' ? 'Ikke relevant – klik for at åbne igen' : derived ? 'Marker hele opgaven (og alle underopgaver) som ikke relevant' : 'Markér som ikke relevant'}
      >
        –
      </button>
    </span>
  );
}

/** Én række i tjeklisten (opgave eller underopgave). */
function Assignee({ value, onChange, label }) {
  const { staff: profiles } = useAuth();
  return (
    <select
      className={`assignee${value ? ' assigned' : ''}`}
      value={value}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label={`Tildelt: ${label}`}
      title="Tildel opgaven til en kollega"
    >
      <option value="">Ikke tildelt</option>
      {value === 'mixed' && <option value="mixed" disabled>Flere personer</option>}
      {profiles.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  );
}

function Row({ title, description, state, derived, counter, commentCount, onDone, onNa, renderComments, renderEdit, sub, assignee, onAssign, stamp, doneDisabled }) {
  const [panel, setPanel] = useState(null); // 'info' | 'comments' | null
  const toggle = (name) => setPanel((p) => (p === name ? null : name));
  return (
    <div className={`row state-${state}${sub ? ' row-sub' : ''}`}>
      <div className="row-main">
        <StatusControl state={state} derived={derived} onDone={onDone} onNa={onNa} label={title} doneDisabled={doneDisabled} />
        <span className="row-title">{title}</span>
        {counter && <span className="row-counter">{counter}</span>}
        {stamp && (state === 'done' || state === 'na') && <span className="stamp" title="Hvem der satte status, og hvornår">{stamp}</span>}
        {onAssign && <Assignee value={assignee || ''} onChange={onAssign} label={title} />}
        {description && (
          <button type="button" className={`icon-btn${panel === 'info' ? ' on' : ''}`} onClick={() => toggle('info')} title="Vis vejledning" aria-expanded={panel === 'info'}>
            ⓘ
          </button>
        )}
        {renderEdit && (
          <button type="button" className={`icon-btn${panel === 'edit' ? ' on' : ''}`} onClick={() => toggle('edit')} title="Rediger opgaven" aria-expanded={panel === 'edit'}>
            ✎
          </button>
        )}
        <button type="button" className={`icon-btn${panel === 'comments' ? ' on' : ''}`} onClick={() => toggle('comments')} title="Kommentarer" aria-expanded={panel === 'comments'}>
          💬{commentCount > 0 && <span className="icon-count">{commentCount}</span>}
        </button>
      </div>
      {panel === 'info' && <div className="row-panel description"><Linkified text={description} /></div>}
      {panel === 'comments' && <div className="row-panel">{renderComments()}</div>}
      {panel === 'edit' && renderEdit && <div className="row-panel">{renderEdit(() => setPanel(null))}</div>}
    </div>
  );
}

const ENV_CHOICES = [
  ['both', 'Test og produktion'],
  ['test', 'Kun test'],
  ['prod', 'Kun produktion'],
];

/** Redigering af en ekstra opgave: titel, vejledning, hvor den gælder, og sletning. */
function SiteTaskEditor({ task, onSave, onDelete, onClose }) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [environments, setEnvironments] = useState(task.environments);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const ok = await onSave({ title: title.trim(), description: description.trim(), environments });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form className="form site-task-editor" onSubmit={submit}>
      <label>
        Opgave
        <input value={title} onChange={(e) => setTitle(e.target.value)} required />
      </label>
      <label>
        Vejledning (valgfri)
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Trin, tips og links. Vises ved ⓘ." />
      </label>
      <label>
        Gælder i
        <select value={environments} onChange={(e) => setEnvironments(e.target.value)}>
          {ENV_CHOICES.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <div className="form-actions">
        <button type="button" className="btn btn-danger btn-sm" onClick={onDelete}>Slet opgave</button>
        <span className="spacer" />
        <button type="button" className="btn btn-sm" onClick={onClose}>Annullér</button>
        <button className="btn btn-primary btn-sm" disabled={busy || !title.trim()}>Gem</button>
      </div>
    </form>
  );
}

/** Boksen nederst, hvor man tilføjer en opgave, der kun gælder dette site. */
function AddSiteTask({ siteName, onAdd }) {
  const [title, setTitle] = useState('');
  const [environments, setEnvironments] = useState('both');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const text = title.trim();
    if (!text || busy) return;
    setBusy(true);
    const ok = await onAdd({ title: text, environments });
    setBusy(false);
    if (ok) setTitle('');
  };

  return (
    <form className="card add-site-task" onSubmit={submit}>
      <h3>Tilføj ekstra opgave til {siteName}</h3>
      <p className="muted small">
        Gælder kun dette site, fx noget sitet selv har bedt om. Alle kan tilføje, rette og slette ekstra opgaver.
      </p>
      <div className="add-site-task-row">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Hvad skal gøres?" aria-label="Ny ekstra opgave" />
        <select value={environments} onChange={(e) => setEnvironments(e.target.value)} aria-label="Hvor gælder opgaven">
          {ENV_CHOICES.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <button className="btn btn-primary" disabled={busy || !title.trim()}>Tilføj opgave</button>
      </div>
    </form>
  );
}

export default function SitePage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAdmin, nameOf } = useAuth();
  const toast = useToast();

  const tab = TABS.includes(params.get('fane')) ? params.get('fane') : 'test';
  const setTab = (t) => setParams({ fane: t }, { replace: true });

  const [site, setSite] = useState(undefined); // undefined = indlæser, null = findes ikke
  const [structure, setStructure] = useState(null);
  const [rows, setRows] = useState([]);
  const [comments, setComments] = useState([]);
  const [siteTasks, setSiteTasks] = useState([]);
  const [goLive, setGoLive] = useState(null);
  const [techRun, setTechRun] = useState(null);
  const [issues, setIssues] = useState([]);
  const [assignRows, setAssignRows] = useState([]);
  const [onlyMine, setOnlyMine] = useState(() => params.get('mine') === '1');
  const [hideDone, setHideDone] = useState(false);
  const [editing, setEditing] = useState(false);

  const loadAll = useCallback(
    async (withStructure = true) => {
      try {
        const [s, p, c, x, st, gl, iss, asg] = await Promise.all([
          api.loadSite(id),
          api.loadProgress(id),
          api.loadComments(id),
          api.loadSiteTasks(id),
          withStructure ? api.loadStructure() : null,
          api.loadGoLiveRuns(id),
          api.loadIssues(id),
          api.loadAssignments(id),
        ]);
        setSite(s);
        setRows(p);
        setComments(c);
        setSiteTasks(x);
        setGoLive(gl.find((r) => r.kind === 'golive') || null);
        setTechRun(gl.find((r) => r.kind === 'technical') || null);
        setIssues(iss);
        setAssignRows(asg);
        if (st) setStructure(st);
      } catch (e) {
        toast.error(e);
        setSite((cur) => (cur === undefined ? null : cur));
      }
    },
    [id, toast]
  );

  useEffect(() => {
    setSite(undefined);
    loadAll(true);
  }, [loadAll]);

  // Live opdatering, når en kollega krydser af eller kommenterer
  const timer = useRef(null);
  useEffect(() => {
    const refresh = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => loadAll(false), 400);
    };
    const channel = supabase
      .channel(`site-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_progress' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sites' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_tasks' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_assignments' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'golive_issues' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'golive_runs' }, refresh)
      .subscribe();
    const onVisible = () => document.visibilityState === 'visible' && loadAll(true);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [id, loadAll]);

  const addIssue = async (values) => {
    try {
      await api.createIssue({ ...values, site_id: id, created_by: user.id });
      await loadAll(false);
    } catch (e) {
      toast.error(e);
      throw e;
    }
  };
  const changeIssue = async (issue, patch) => {
    setIssues((cur) => cur.map((i) => (i.id === issue.id ? { ...i, ...patch } : i)));
    try {
      await api.updateIssue(issue.id, patch);
    } catch (e) {
      toast.error(e);
    }
    await loadAll(false);
  };
  const removeIssue = async (issue) => {
    if (!window.confirm('Slet spørgsmålet?')) return;
    try {
      await api.deleteIssue(issue.id);
    } catch (e) {
      toast.error(e);
    }
    await loadAll(false);
  };

  const tree = useMemo(
    () => withSiteTasks(structure ? buildTree(structure) : [], siteTasks),
    [structure, siteTasks]
  );
  const index = useMemo(() => indexProgress(rows), [rows]);
  const stamps = useMemo(() => indexStamps(rows), [rows]);
  const assignments = useMemo(() => indexAssignments(assignRows), [assignRows]);
  const stats = useMemo(() => siteStats(tree, rows), [tree, rows]);

  const commentCounts = useMemo(() => {
    const map = new Map();
    for (const c of comments) {
      const key = c.subtask_id
        ? `s:${c.subtask_id}`
        : c.site_task_id
          ? `x:${c.site_task_id}`
          : c.task_id
            ? `t:${c.task_id}`
            : null;
      if (key) map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [comments]);

  const commentsFor = (taskId, subtaskId, siteTaskId = null) =>
    comments.filter(
      (c) =>
        (c.task_id || null) === (taskId || null) &&
        (c.subtask_id || null) === (subtaskId || null) &&
        (c.site_task_id || null) === (siteTaskId || null)
    );

  // ----- Handlinger -----

  /** steps: [{kind,id}], status: 'done' | 'na' | null */
  const setStatus = async (env, steps, status) => {
    if (steps.length === 0) return;
    const keyOf = (r) =>
      r.task_id
        ? stepKey(r.environment, 't', r.task_id)
        : r.site_task_id
          ? stepKey(r.environment, 'x', r.site_task_id)
          : stepKey(r.environment, 's', r.subtask_id);
    const keys = new Set(steps.map((s) => stepKey(env, s.kind, s.id)));
    const previous = rows;
    setRows((cur) => {
      const kept = cur.filter((r) => !keys.has(keyOf(r)));
      if (!status) return kept;
      return [
        ...kept,
        ...steps.map((s) => ({
          site_id: id,
          environment: env,
          task_id: s.kind === 't' ? s.id : null,
          subtask_id: s.kind === 's' ? s.id : null,
          site_task_id: s.kind === 'x' ? s.id : null,
          status,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        })),
      ];
    });
    try {
      await api.setStatus(id, env, steps, status, user.id);
    } catch (e) {
      setRows(previous);
      toast.error(`Kunne ikke gemme: ${e.message}`);
    }
  };

  /** Tildel (eller fjern tildeling for) en række trin. */
  const assign = async (env, steps, userId) => {
    if (steps.length === 0) return;
    const keyOf = (r) =>
      r.task_id
        ? stepKey(r.environment, 't', r.task_id)
        : r.site_task_id
          ? stepKey(r.environment, 'x', r.site_task_id)
          : stepKey(r.environment, 's', r.subtask_id);
    const keys = new Set(steps.map((s) => stepKey(env, s.kind, s.id)));
    const previous = assignRows;
    setAssignRows((cur) => {
      const kept = cur.filter((r) => !keys.has(keyOf(r)));
      if (!userId) return kept;
      return [
        ...kept,
        ...steps.map((s) => ({
          site_id: id,
          environment: env,
          task_id: s.kind === 't' ? s.id : null,
          subtask_id: s.kind === 's' ? s.id : null,
          site_task_id: s.kind === 'x' ? s.id : null,
          user_id: userId,
        })),
      ];
    });
    try {
      await api.setAssignment(id, env, steps, userId, user.id);
    } catch (e) {
      setAssignRows(previous);
      toast.error(`Kunne ikke gemme tildelingen: ${e.message}`);
    }
  };

  const addComment = async (body, { taskId = null, subtaskId = null, siteTaskId = null, env = null }) => {
    try {
      const created = await api.addComment({
        site_id: id,
        environment: env,
        task_id: taskId,
        subtask_id: subtaskId,
        site_task_id: siteTaskId,
        author_id: user.id,
        body,
      });
      setComments((cur) => [...cur, created]);
    } catch (e) {
      toast.error(`Kunne ikke gemme kommentaren: ${e.message}`);
      throw e;
    }
  };

  const removeComment = async (commentId) => {
    try {
      await api.deleteComment(commentId);
      setComments((cur) => cur.filter((c) => c.id !== commentId));
    } catch (e) {
      toast.error(e);
    }
  };

  /** Returnerer true, hvis det lykkedes (så formularen kan lukke/nulstille). */
  const addSiteTask = async ({ title, environments }) => {
    try {
      const position = siteTasks.reduce((max, t) => Math.max(max, t.position), 0) + 1;
      const created = await api.createSiteTask({
        site_id: id,
        title,
        environments,
        position,
        created_by: user.id,
      });
      setSiteTasks((cur) => [...cur, created]);
      return true;
    } catch (e) {
      toast.error(`Kunne ikke tilføje opgaven: ${e.message}`);
      return false;
    }
  };

  const saveSiteTask = async (task, patch) => {
    try {
      await api.updateSiteTask(task.id, patch);
      setSiteTasks((cur) => cur.map((t) => (t.id === task.id ? { ...t, ...patch } : t)));
      return true;
    } catch (e) {
      toast.error(`Kunne ikke gemme opgaven: ${e.message}`);
      return false;
    }
  };

  const removeSiteTask = async (task) => {
    if (!window.confirm(`Slet "${task.title}"? Afkrydsninger og kommentarer på opgaven bliver også slettet.`)) return;
    try {
      await api.deleteSiteTask(task.id);
      setSiteTasks((cur) => cur.filter((t) => t.id !== task.id));
      setRows((cur) => cur.filter((r) => r.site_task_id !== task.id));
      setComments((cur) => cur.filter((c) => c.site_task_id !== task.id));
    } catch (e) {
      toast.error(`Kunne ikke slette opgaven: ${e.message}`);
    }
  };

  const saveSite = async (values) => {
    try {
      await api.updateSite(id, values);
      setSite((cur) => ({ ...cur, ...values }));
      setEditing(false);
    } catch (e) {
      toast.error(e);
    }
  };

  const removeSite = async () => {
    if (!window.confirm(`Slet "${site.name}" med alle afkrydsninger og kommentarer? Det kan ikke fortrydes.`)) return;
    try {
      await api.deleteSite(id);
      navigate('/', { replace: true });
    } catch (e) {
      toast.error(e);
    }
  };

  // ----- Visning -----

  if (site === undefined) return <p className="muted">Indlæser site…</p>;
  if (site === null) {
    return (
      <div className="card empty">
        <p>Sitet findes ikke (eller er slettet).</p>
        <Link to="/" className="btn">Til forsiden</Link>
      </div>
    );
  }

  const isLive = !!goLive?.finished_at || !!site?.already_live;
  const techDone = !!techRun?.finished_at;
  const complete = stats.total.total > 0 && stats.total.pct === 100;
  const days = daysUntil(site.deadline);
  const canDelete = isAdmin || site.created_by === user.id;

  const stampOf = (kind, stepId, env) => {
    const st = stamps.get(stepKey(env, kind, stepId));
    if (!st || (!st.by && !st.at)) return null;
    return [st.by ? nameOf(st.by) : null, st.at ? formatDateTime(st.at) : null].filter(Boolean).join(' · ');
  };

  /** Ændrer en underopgave. Åbnes den igen, mens overskriften er udført, åbnes overskriften også. */
  const changeSub = (env, task, sub, status) => {
    setStatus(env, [{ kind: 's', id: sub.id }], status);
    if (!status && index.get(stepKey(env, 't', task.id)) === 'done') {
      setStatus(env, [{ kind: 't', id: task.id }], null);
    }
  };

  const renderTask = (task, env) => {
    const state = overallState(task, env, index);
    if (hideDone && (state === 'done' || state === 'na')) return null;
    if (onlyMine && !assignedTo(task, env, assignments, user.id)) return null;

    const hasSubs = task.subtasks.length > 0;
    const isExtra = task.kind === 'x';
    const statusOf = (step) => index.get(stepKey(env, step.kind, step.id));

    // Opgaven selv er altid ét trin. Med underopgaver sættes den ikke automatisk, men kan først
    // markeres som udført, når alle underopgaver er afkrydset (✓ eller –).
    const steps = taskSteps(task);
    const own = steps[0];
    const subDone = task.subtasks.filter((x) => index.get(stepKey(env, 's', x.id)) === 'done').length;
    const subBase = task.subtasks.filter((x) => index.get(stepKey(env, 's', x.id)) !== 'na').length;
    const ownDone = () => setStatus(env, [own], statusOf(own) === 'done' ? null : 'done');
    const ownNa = () => {
      if (!hasSubs) return setStatus(env, [own], statusOf(own) === 'na' ? null : 'na');
      // "–" på overskriften gælder hele opgaven med alle underopgaver
      if (statusOf(own) === 'na') setStatus(env, steps, null);
      else setStatus(env, steps, 'na');
    };

    return (
      <div className="task" key={task.id}>
        <Row
          title={task.title}
          description={task.description}
          state={state}
          derived={hasSubs}
          doneDisabled={hasSubs && !canCompleteParent(task, env, index)}
          counter={hasSubs && subBase > 0 ? `${subDone}/${subBase}` : null}
          stamp={stampOf(own.kind, own.id, env)}
          commentCount={commentCounts.get(`${isExtra ? 'x' : 't'}:${task.id}`) || 0}
          onDone={ownDone}
          onNa={ownNa}
          assignee={assigneeOf(task, env, assignments)}
          onAssign={(userId) => assign(env, steps, userId)}
          renderEdit={
            isExtra
              ? (close) => (
                  <SiteTaskEditor
                    task={task}
                    onSave={(patch) => saveSiteTask(task, patch)}
                    onDelete={() => removeSiteTask(task)}
                    onClose={close}
                  />
                )
              : undefined
          }
          renderComments={() => (
            <Comments
              comments={isExtra ? commentsFor(null, null, task.id) : commentsFor(task.id, null)}
              onAdd={(body) => addComment(body, isExtra ? { siteTaskId: task.id, env } : { taskId: task.id, env })}
              onDelete={removeComment}
              placeholder={`Kommentar til "${task.title}"…`}
            />
          )}
        />
        {hasSubs && (
          <div className="subtasks">
            {task.subtasks.map((sub) => {
              const status = statusOf({ kind: 's', id: sub.id });
              if (hideDone && status) return null;
              if (onlyMine && assignments.get(stepKey(env, 's', sub.id)) !== user.id) return null;
              const subState = status || 'open';
              return (
                <Row
                  key={sub.id}
                  sub
                  title={sub.title}
                  description={sub.description}
                  state={subState}
                  commentCount={commentCounts.get(`s:${sub.id}`) || 0}
                  assignee={assignments.get(stepKey(env, 's', sub.id)) || ''}
                  onAssign={(userId) => assign(env, [{ kind: 's', id: sub.id }], userId)}
                  stamp={stampOf('s', sub.id, env)}
                  onDone={() => changeSub(env, task, sub, status === 'done' ? null : 'done')}
                  onNa={() => changeSub(env, task, sub, status === 'na' ? null : 'na')}
                  renderComments={() => (
                    <Comments
                      comments={commentsFor(null, sub.id)}
                      onAdd={(body) => addComment(body, { subtaskId: sub.id, env })}
                      onDelete={removeComment}
                      placeholder={`Kommentar til "${sub.title}"…`}
                    />
                  )}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderChecklist = (env) => {
    if (tree.every((s) => s.tasks.length === 0)) {
      return (
        <div className="card empty">
          <p>Der er endnu ingen opgaver på listen.</p>
          {isAdmin ? <Link to="/admin/opgaver" className="btn btn-primary">Opret opgaver</Link> : <p className="muted">En administrator kan oprette dem.</p>}
        </div>
      );
    }
    return tree.map((section) => {
      const tasks = section.tasks.filter((t) => appliesTo(t, env));
      if (tasks.length === 0) return null;
      const s = finish(rawSectionStats(section, env, index));
      const body = tasks.map((t) => renderTask(t, env)).filter(Boolean);
      if (hideDone && body.length === 0) return null;
      return (
        <section className={`card checklist-section env-${env}${section.extra ? ' checklist-extra' : ''}`} key={section.id}>
          <header className="section-head">
            <h3>{section.title}</h3>
            {section.extra && <span className="tag">Kun dette site</span>}
            <span className={`env-chip env-chip-${env}`}>{ENV_LABEL[env].toUpperCase()}</span>
            <span className="section-count">{s.base > 0 ? `${s.done}/${s.base}` : 'Alt irrelevant'}</span>
            <span className="section-mini" aria-hidden="true">
              <span style={{ width: `${s.pct}%` }} />
            </span>
          </header>
          {body}
        </section>
      );
    });
  };

  return (
    <div>
      <p className="breadcrumb"><Link to="/">← Alle sites</Link></p>

      <div className="card site-head-card">
        <div className="site-head-top">
          <div>
            <h1>{site.name}</h1>
            <dl className="meta">
              <div><dt>Ansvarlig</dt><dd>{nameOf(site.responsible_id) || 'Ingen'}</dd></div>
              <div><dt>Oprettet</dt><dd>{formatDate(site.created_at)}</dd></div>
              <div>
                <dt>Deadline</dt>
                <dd>
                  {site.deadline ? formatDate(site.deadline) : 'Ingen'}{' '}
                  {techDone && <span className="badge badge-tech">Teknisk live</span>}{' '}
                  {isLive && <span className="badge badge-live">Live</span>}
                  {!isLive && site.deadline && !complete && days < 0 && <span className="badge badge-danger">Overskredet</span>}
                  {!isLive && site.deadline && !complete && days >= 0 && days <= 7 && <span className="badge badge-warn">{days === 0 ? 'I dag' : `${days} dg.`}</span>}
                </dd>
              </div>
            </dl>
          </div>
          <div className="site-head-actions">
            <Link
              to={`/sites/${id}/technical-go-live`}
              className={`btn ${techDone ? 'btn-soft' : techRun ? 'btn-primary' : ''} btn-golive`}
            >
              {techDone ? 'Technical go-live gennemført ✓' : techRun ? 'Technical go-live: i gang →' : 'Technical go-live →'}
            </Link>
            <Link
              to={`/sites/${id}/go-live`}
              className={`btn ${goLive?.finished_at || site.already_live ? 'btn-soft' : 'btn-primary'} btn-golive`}
              title={!goLive && !techDone ? 'Låst, indtil technical go-live er gennemført' : undefined}
            >
              {goLive?.finished_at ? 'Go-live gennemført ✓' : site.already_live && !goLive ? 'Allerede live ✓' : goLive ? 'Go-live: i gang →' : techDone ? 'Go-live →' : '🔒 Go-live'}
            </Link>
            <button className="btn" onClick={() => setEditing(true)}>Rediger site</button>
          </div>
        </div>
        <div className="site-bars">
          <ProgressBar label="Samlet" stat={stats.total} tone="total" />
          <ProgressBar label="Test" stat={stats.test} tone="test" />
          <ProgressBar label="Produktion" stat={stats.prod} tone="prod" />
        </div>
      </div>

      <div className="tabs" role="tablist">
        {ENVS.map((env) => (
          <button key={env} role="tab" aria-selected={tab === env} className={`tab tab-${env}${tab === env ? ' active' : ''}`} onClick={() => setTab(env)}>
            {ENV_LABEL[env]} <span className="tab-pct">{stats[env].pct}%</span>
          </button>
        ))}
        <button role="tab" aria-selected={tab === 'spoergsmaal'} className={`tab${tab === 'spoergsmaal' ? ' active' : ''}`} onClick={() => setTab('spoergsmaal')}>
          Spørgsmål efter go-live
          {issues.filter((i) => i.status === 'open').length > 0 && <span className="tab-pct">{issues.filter((i) => i.status === 'open').length}</span>}
        </button>
        <button role="tab" aria-selected={tab === 'kommentarer'} className={`tab${tab === 'kommentarer' ? ' active' : ''}`} onClick={() => setTab('kommentarer')}>
          Kommentarer til sitet
          {commentsFor(null, null).length > 0 && <span className="tab-pct">{commentsFor(null, null).length}</span>}
        </button>
      </div>

      {tab !== 'kommentarer' && tab !== 'spoergsmaal' && (
        <>
          <div className={`env-banner env-banner-${tab}`} role="status">
            <strong>{ENV_LABEL[tab].toUpperCase()}</strong>
            <span>Du krydser af i {ENV_LABEL[tab].toLowerCase()} for {site.name}</span>
          </div>
          <div className="toolbar">
            <label className="inline check">
              <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
              Skjul færdige og irrelevante
            </label>
            <label className="inline check">
              <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
              Kun mine opgaver
            </label>
            <span className="legend muted small">✓ færdig · – ikke relevant · klik igen for at fortryde</span>
          </div>
          {renderChecklist(tab)}
          <AddSiteTask siteName={site.name} onAdd={addSiteTask} />
        </>
      )}

      {tab === 'spoergsmaal' && (
        <div className="issues">
          {!isLive && <div className="notice notice-warn">Sitet er ikke gået live endnu, men du kan godt registrere spørgsmål.</div>}
          <IssueForm onAdd={addIssue} />
          {issues.length === 0 && <p className="muted">Ingen spørgsmål registreret endnu.</p>}
          {[...issues].sort((a, b) => (a.status === b.status ? 0 : a.status === 'open' ? -1 : 1)).map((i) => (
            <IssueCard key={i.id} issue={i} onChange={(patch) => changeIssue(i, patch)} onDelete={() => removeIssue(i)} />
          ))}
        </div>
      )}

      {tab === 'kommentarer' && (
        <div className="card pad">
          <Comments
            comments={commentsFor(null, null)}
            onAdd={(body) => addComment(body, {})}
            onDelete={removeComment}
            placeholder="Skriv en kommentar til hele sitet…"
          />
        </div>
      )}

      {editing && (
        <Modal title="Rediger site" onClose={() => setEditing(false)}>
          <SiteForm
            initial={site}
            submitLabel="Gem"
            onSubmit={saveSite}
            onCancel={() => setEditing(false)}
            extra={canDelete && <button type="button" className="btn btn-danger" onClick={removeSite}>Slet site</button>}
          />
        </Modal>
      )}
    </div>
  );
}
