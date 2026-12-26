import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { CATEGORIES, CATEGORY_KEYS, dateKey } from '../lib/inquiries';

const MINUTE_PRESETS = [5, 10, 15, 30, 45, 60, 90, 120];

/**
 * Registrering/redigering af en henvendelse. Obligatorisk: specialist og kategori.
 * Valgfrit: site, tid brugt, behandlet af (ikke for support) og note.
 */
export default function InquiryForm({ specialists, sites, initial, onSubmit, onCancel, submitLabel = 'Registrér' }) {
  const { user, staff, isSupport } = useAuth();
  const editing = !!initial;
  const blank = () => ({
    inquiry_date: dateKey(new Date()),
    specialist_id: '',
    category: '',
    site_id: '',
    minutes: '',
    handled_by: isSupport ? '' : user.id,
    note: '',
  });
  const [v, setV] = useState(() =>
    initial
      ? {
          inquiry_date: initial.inquiry_date,
          specialist_id: initial.specialist_id,
          category: initial.category,
          site_id: initial.site_id || '',
          minutes: initial.minutes ?? '',
          handled_by: initial.handled_by || '',
          note: initial.note || '',
        }
      : blank()
  );
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((cur) => ({ ...cur, [k]: e.target.value }));
  const usable = specialists.filter((s) => s.active || s.id === v.specialist_id);

  const submit = async (e) => {
    e.preventDefault();
    if (!v.specialist_id || !v.category || busy) return;
    setBusy(true);
    try {
      await onSubmit({
        inquiry_date: v.inquiry_date,
        specialist_id: v.specialist_id,
        category: v.category,
        site_id: v.site_id || null,
        minutes: v.minutes === '' ? null : Math.max(0, Math.min(1440, Number(v.minutes))),
        handled_by: isSupport ? initial?.handled_by || null : v.handled_by || null,
        note: v.note.trim(),
      });
      // Efter en ny registrering er formularen klar til den næste (datoen bevares)
      if (!editing) setV({ ...blank(), inquiry_date: v.inquiry_date });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="inq-form" onSubmit={submit}>
      <div className="inq-row">
        <label>
          Dato
          <input type="date" value={v.inquiry_date} onChange={set('inquiry_date')} required />
        </label>
        <label>
          Fra specialist
          <select value={v.specialist_id} onChange={set('specialist_id')} required>
            <option value="">Vælg…</option>
            {usable.map((s) => (
              <option key={s.id} value={s.id}>{s.name}{s.active ? '' : ' (skjult)'}</option>
            ))}
          </select>
        </label>
        <fieldset className="inq-cat">
          <legend>Kategori</legend>
          <div className="seg">
            {CATEGORY_KEYS.map((k) => (
              <label key={k} className={`seg-opt cat-${k}${v.category === k ? ' on' : ''}`} title={`${CATEGORIES[k].title}: ${CATEGORIES[k].hint}`}>
                <input type="radio" name={`cat-${editing ? initial.id : 'new'}`} value={k} checked={v.category === k} onChange={set('category')} required />
                {k}
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          <span>Site <span className="muted">(valgfrit)</span></span>
          <select value={v.site_id} onChange={set('site_id')}>
            <option value="">Intet site</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Tid brugt <span className="muted">(valgfrit)</span></span>
          <span className="minutes-row">
            <input type="number" min="0" max="1440" step="5" list="inq-minutes" value={v.minutes} onChange={set('minutes')} placeholder="min" aria-label="Tid brugt i minutter" />
            <datalist id="inq-minutes">
              {MINUTE_PRESETS.map((m) => <option key={m} value={m} />)}
            </datalist>
          </span>
        </label>
        {!isSupport && (
          <label>
            <span>Behandlet af <span className="muted">(valgfrit)</span></span>
            <select value={v.handled_by} onChange={set('handled_by')}>
              <option value="">Ingen</option>
              {staff.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="inq-row">
        <label className="inq-note">
          <span>Note <span className="muted">(valgfrit)</span></span>
          <input value={v.note} onChange={set('note')} maxLength={500} placeholder="Hvad handlede henvendelsen om?" />
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy || !v.specialist_id || !v.category}>
          {busy ? 'Gemmer…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>Annullér</button>
        )}
      </div>
    </form>
  );
}
