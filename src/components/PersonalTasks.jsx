import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { formatDate } from '../lib/format';
import Comments from './Comments';

export const DIFFICULTY = { let: 'Let', mellem: 'Mellem', svaer: 'Svær' };

/**
 * Egne opgaver: alle kan se og kommentere dem; kun ejeren kan oprette, ændre, afkrydse og slette sine egne.
 * Hver opgave har oprettelsesdato, udførtdato, et valgfrit site og en kommentartråd.
 */
export default function PersonalTasks({ personal, comments, reload }) {
  const { user, nameOf } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState('mellem');
  const [siteId, setSiteId] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [sites, setSites] = useState([]);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    api.loadSites().then(setSites).catch((e) => console.error(e));
  }, []);
  const siteName = (id) => sites.find((s) => s.id === id)?.name;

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
      await api.addPersonalTask(user.id, title.trim(), difficulty, siteId || null);
      setTitle('');
      setSiteId('');
    });
    setBusy(false);
  };

  const visible = personal.filter((t) => !filter || t.difficulty === filter);
  const mine = visible.filter((t) => t.owner_id === user.id);
  const others = visible.filter((t) => t.owner_id !== user.id && !t.done);
  const byOwner = [...new Set(others.map((t) => t.owner_id))];
  const sorted = (list) => [...list].sort((a, b) => Number(a.done) - Number(b.done));
  const commentsOf = (id) => comments.filter((c) => c.task_id === id);

  const item = (t, own) => {
    const count = commentsOf(t.id).length;
    const open = openId === t.id;
    return (
      <div className={`personal-item${t.done ? ' is-done' : ''}`} key={t.id}>
        <div className="personal-row">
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
          <button
            type="button"
            className="btn-link"
            aria-expanded={open}
            onClick={() => setOpenId(open ? null : t.id)}
          >
            {open ? 'Luk' : `Kommentarer${count ? ` (${count})` : ''}`}
          </button>
        </div>
        <div className="personal-meta muted">
          {t.site_id && siteName(t.site_id) && (
            <span>
              Site: <Link to={`/sites/${t.site_id}`}>{siteName(t.site_id)}</Link>
            </span>
          )}
          <span>Oprettet {formatDate(t.created_at)}</span>
          {t.done && t.done_at && <span>Udført {formatDate(t.done_at)}</span>}
        </div>
        {open && (
          <div className="personal-detail">
            {own && (
              <div className="personal-edit">
                <label>
                  Site{' '}
                  <select
                    value={t.site_id || ''}
                    onChange={(e) => run(() => api.updatePersonalTask(t.id, { site_id: e.target.value || null }))}
                    aria-label={`Site for ${t.title}`}
                  >
                    <option value="">Intet site</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Sværhedsgrad{' '}
                  <select
                    value={t.difficulty}
                    onChange={(e) => run(() => api.updatePersonalTask(t.id, { difficulty: e.target.value }))}
                    aria-label={`Sværhedsgrad for ${t.title}`}
                  >
                    {Object.entries(DIFFICULTY).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => window.confirm('Slet opgaven og dens kommentarer?') && run(() => api.deletePersonalTask(t.id))}
                  aria-label={`Slet ${t.title}`}
                >
                  Slet opgave
                </button>
              </div>
            )}
            <Comments
              comments={commentsOf(t.id)}
              onAdd={(body) => run(() => api.addPersonalTaskComment({ task_id: t.id, author_id: user.id, body }))}
              onDelete={(id) => run(() => api.deletePersonalTaskComment(id))}
            />
          </div>
        )}
      </div>
    );
  };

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
          <select value={siteId} onChange={(e) => setSiteId(e.target.value)} aria-label="Site (valgfrit)">
            <option value="">Intet site</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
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
