import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { useMyTasks } from '../lib/mytasks';
import { ENV_LABEL } from '../lib/progress';
import { formatDate } from '../lib/format';

/** Overblik over åbne opgaver, der er tildelt den indloggede bruger – samlet pr. site. */
const DIFFICULTY = { let: 'Let', mellem: 'Mellem', svaer: 'Svær' };

/** Egne opgaver: alle kan se dem, kun ejeren kan oprette, afkrydse og slette sine egne. */
function PersonalTasks({ personal, reload }) {
  const { user, nameOf } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState('mellem');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    try {
      await fn();
      await reload();
    } catch (e) {
      toast.error(e);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    await run(async () => {
      await api.addPersonalTask(user.id, title.trim(), difficulty);
      setTitle('');
    });
    setBusy(false);
  };

  const visible = personal.filter((t) => !filter || t.difficulty === filter);
  const mine = visible.filter((t) => t.owner_id === user.id);
  const others = visible.filter((t) => t.owner_id !== user.id && !t.done);
  const byOwner = [...new Set(others.map((t) => t.owner_id))];
  const sorted = (list) => [...list].sort((a, b) => Number(a.done) - Number(b.done));

  const item = (t, own) => (
    <div className={`personal-item${t.done ? ' is-done' : ''}`} key={t.id}>
      <input
        type="checkbox"
        checked={t.done}
        disabled={!own}
        aria-label={`Udført: ${t.title}`}
        onChange={() =>
          run(() => api.updatePersonalTask(t.id, { done: !t.done, done_at: t.done ? null : new Date().toISOString() }))
        }
      />
      <span className="personal-title">{t.title}</span>
      <span className={`badge badge-diff diff-${t.difficulty}`}>{DIFFICULTY[t.difficulty]}</span>
      {own && (
        <button type="button" className="btn-link" onClick={() => run(() => api.deletePersonalTask(t.id))} aria-label={`Slet ${t.title}`}>
          Slet
        </button>
      )}
    </div>
  );

  return (
    <section className="card mine-group">
      <header>
        <h3>Egne opgaver</h3>
        <label className="muted">
          Vis{' '}
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrér på sværhedsgrad">
            <option value="">alle</option>
            {Object.entries(DIFFICULTY).map(([k, v]) => (
              <option key={k} value={k}>{v.toLowerCase()}</option>
            ))}
          </select>
        </label>
      </header>
      <div className="mine-env">
        <form className="personal-form" onSubmit={add}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ny opgave…" aria-label="Titel på ny opgave" maxLength={200} />
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} aria-label="Sværhedsgrad">
            {Object.entries(DIFFICULTY).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <button type="submit" className="btn" disabled={!title.trim() || busy}>Tilføj</button>
        </form>
        {mine.length === 0 && <p className="muted">Du har ingen egne opgaver endnu.</p>}
        {sorted(mine).map((t) => item(t, true))}
        {byOwner.map((owner) => (
          <div key={owner}>
            <h4>{(nameOf(owner) || 'Ukendt').toUpperCase()}</h4>
            {others.filter((t) => t.owner_id === owner).map((t) => item(t, false))}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function MyTasks() {
  const { loading, groups, count, personal, reload } = useMyTasks();

  return (
    <div>
      <div className="page-head">
        <h1>Mine opgaver</h1>
        {count > 0 && <span className="muted">{count} åbne</span>}
      </div>

      {loading && <p className="muted">Indlæser dine opgaver…</p>}
      {!loading && <PersonalTasks personal={personal} reload={reload} />}
      {!loading && groups.length === 0 && (
        <p className="muted">Ingen åbne site-opgaver tildelt dig. Når en kollega tildeler dig noget, dukker det op her.</p>
      )}

      {groups.map(({ site, envs, count: n }) => (
        <section className="card mine-group" key={site.id}>
          <header>
            <h3>
              <Link to={`/sites/${site.id}?mine=1`}>{site.name}</Link>
            </h3>
            {site.deadline && <span className="muted">Deadline {formatDate(site.deadline)}</span>}
            <span className="badge badge-mine">{n} til dig</span>
          </header>
          {envs.map(({ env, items }) => (
            <div className="mine-env" key={env}>
              <h4>
                <Link to={`/sites/${site.id}?fane=${env}&mine=1`}>{ENV_LABEL[env].toUpperCase()}</Link>
              </h4>
              {items.map(({ task, section, open }) => {
                const subs = task.subtasks.filter((s) => open.some((o) => o.kind === 's' && o.id === s.id));
                const ownOpen = open.some((o) => o.kind !== 's');
                return (
                  <div className="mine-item" key={task.id}>
                    <Link to={`/sites/${site.id}?fane=${env}&mine=1`}>{task.title}</Link>
                    <div className="muted">
                      {section.title}
                      {subs.length > 0 && <> · Underopgaver: {subs.map((s) => s.title).join(', ')}</>}
                      {task.subtasks.length > 0 && ownOpen && <> · Overskriften skal krydses af</>}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
