import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../lib/api';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { formatDate } from '../lib/format';
import Modal from '../components/Modal';
import InquiryForm from '../components/InquiryForm';
import InquiryChart from '../components/InquiryChart';
import {
  CATEGORIES, CATEGORY_KEYS, applyFilters, dailyCounts, dateKey, defaultRange, goLiveMarkers, minutesSummary, summarize,
} from '../lib/inquiries';

function CategoryTag({ k }) {
  return <span className={`cat-tag cat-${k}`} title={`${CATEGORIES[k].title}: ${CATEGORIES[k].hint}`}>{k}</span>;
}

/** Specialistlisten: faste navne, så data ikke mudres af stavefejl og store/små bogstaver. */
function SpecialistManager({ specialists, reload }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const run = async (fn) => {
    try {
      await fn();
      await reload();
    } catch (e) {
      toast.error(/foreign key|violates/i.test(e?.message || '') ? 'Specialisten har henvendelser og kan ikke slettes. Skjul i stedet.' : /duplicate|unique/i.test(e?.message || '') ? 'Navnet findes allerede.' : e);
    }
  };
  return (
    <details className="card pad specialists">
      <summary>Specialister ({specialists.filter((s) => s.active).length})</summary>
      <form
        className="inq-row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          await run(() => api.addSpecialist(name));
          setName('');
        }}
      >
        <label className="inq-note">
          Tilføj specialist
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Fornavn Efternavn" maxLength={80} />
        </label>
        <button className="btn" disabled={!name.trim()}>Tilføj</button>
      </form>
      <ul className="specialist-list">
        {specialists.map((s) => (
          <li key={s.id} className={s.active ? '' : 'muted'}>
            <span>{s.name}{!s.active && ' (skjult)'}</span>
            <span>
              <button type="button" className="link-btn small" onClick={() => run(() => api.updateSpecialist(s.id, { active: !s.active }))}>
                {s.active ? 'Skjul' : 'Vis igen'}
              </button>
              {' · '}
              <button
                type="button"
                className="link-btn danger small"
                onClick={() => window.confirm(`Slet ${s.name}? Det kan kun lade sig gøre, hvis der ingen henvendelser er.`) && run(() => api.deleteSpecialist(s.id))}
              >
                Slet
              </button>
            </span>
          </li>
        ))}
        {specialists.length === 0 && <li className="muted">Ingen specialister endnu. Tilføj de første, før du kan registrere.</li>}
      </ul>
    </details>
  );
}

export default function Inquiries() {
  const { isSupport, user, nameOf, staff } = useAuth();
  const toast = useToast();
  const today = dateKey(new Date());
  const [inquiries, setInquiries] = useState([]);
  const [specialists, setSpecialists] = useState([]);
  const [siteOptions, setSiteOptions] = useState([]);
  const [sites, setSites] = useState([]);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [range, setRange] = useState(() => defaultRange(today));
  const [filters, setFilters] = useState({ category: '', specialistId: '', handledBy: '' });

  const load = useCallback(async () => {
    try {
      const [inq, spec, opts] = await Promise.all([api.loadInquiries(), api.loadSpecialists(), api.loadSiteOptions()]);
      setInquiries(inq);
      setSpecialists(spec);
      setSiteOptions(opts);
      if (!isSupport) {
        const [s, r] = await Promise.all([api.loadSites(), api.loadAllGoLiveRuns()]);
        setSites(s);
        setRuns(r);
      }
    } catch (e) {
      toast.error(e);
    } finally {
      setLoading(false);
    }
  }, [isSupport, toast]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel('inquiries')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inquiries' }, () => load())
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [load]);

  const specialistName = useMemo(() => new Map(specialists.map((s) => [s.id, s.name])), [specialists]);
  const siteName = useMemo(() => new Map(siteOptions.map((s) => [s.id, s.name])), [siteOptions]);

  const add = async (values) => {
    try {
      await api.addInquiry({ ...values, created_by: user.id });
      toast.success('Henvendelsen er registreret.');
      await load();
    } catch (e) {
      toast.error(e);
      throw e;
    }
  };

  const save = async (values) => {
    try {
      await api.updateInquiry(editing.id, values);
      setEditing(null);
      await load();
    } catch (e) {
      toast.error(e);
      throw e;
    }
  };

  const remove = async (q) => {
    if (!window.confirm('Slet henvendelsen?')) return;
    try {
      await api.deleteInquiry(q.id);
      await load();
    } catch (e) {
      toast.error(e);
    }
  };

  const filtered = useMemo(() => applyFilters(inquiries, { ...range, ...filters }), [inquiries, range, filters]);
  const summary = useMemo(() => summarize(filtered), [filtered]);
  const time = useMemo(() => minutesSummary(filtered), [filtered]);
  const days = useMemo(() => dailyCounts(filtered, range.from, range.to), [filtered, range]);
  const markers = useMemo(() => goLiveMarkers(sites, runs), [sites, runs]);
  const rangeOk = range.from && range.to && range.from <= range.to;

  const setF = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const canChange = (q) => !isSupport || q.created_by === user.id;
  const list = isSupport ? inquiries : filtered;

  return (
    <div>
      <div className="page-head">
        <h1>Henvendelser</h1>
      </div>

      <section className="card pad">
        <h3>Registrér henvendelse</h3>
        {loading ? (
          <p className="muted">Indlæser…</p>
        ) : specialists.filter((s) => s.active).length === 0 ? (
          <p className="muted">Der er ingen specialister på listen endnu.{isSupport ? ' Bed en administrator eller SME om at tilføje dem.' : ' Tilføj dem nederst på siden.'}</p>
        ) : (
          <InquiryForm specialists={specialists} sites={siteOptions} onSubmit={add} />
        )}
        <div className="cat-legend">
          {CATEGORY_KEYS.map((k) => (
            <span key={k}><CategoryTag k={k} /> {CATEGORIES[k].title} – <span className="muted">{CATEGORIES[k].hint}</span></span>
          ))}
        </div>
      </section>

      {!isSupport && (
        <section className="card pad">
          <h3>Belastning på SME-teamet</h3>
          <div className="inq-row filters">
            <label>Fra<input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></label>
            <label>Til<input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></label>
            <button type="button" className="btn btn-sm" onClick={() => setRange(defaultRange(today))}>Nulstil tidsrum</button>
            <label>Kategori
              <select value={filters.category} onChange={setF('category')}>
                <option value="">Alle</option>
                {CATEGORY_KEYS.map((k) => <option key={k} value={k}>{k} – {CATEGORIES[k].title}</option>)}
              </select>
            </label>
            <label>Specialist
              <select value={filters.specialistId} onChange={setF('specialistId')}>
                <option value="">Alle</option>
                {specialists.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label>Behandlet af
              <select value={filters.handledBy} onChange={setF('handledBy')}>
                <option value="">Alle</option>
                {staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </div>

          {!rangeOk ? (
            <p className="form-error">"Fra" skal være før eller samme dag som "Til".</p>
          ) : (
            <>
              <div className="inq-summary" aria-live="polite">
                {CATEGORY_KEYS.map((k) => (
                  <span key={k} className="inq-stat">
                    <CategoryTag k={k} /> <strong>{summary[k].pct} %</strong> <span className="muted">({summary[k].n})</span>
                  </span>
                ))}
                <span className="inq-stat"><strong>I alt {summary.total}</strong></span>
                {time.count > 0 && (
                  <span className="inq-stat muted">
                    Tid brugt: {Math.floor(time.minutes / 60)} t {time.minutes % 60} min ({time.count} med tid)
                  </span>
                )}
              </div>
              <div className="chart-legend">
                {CATEGORY_KEYS.map((k) => <span key={k}><i className={`sw cat-${k}`} />{k} {CATEGORIES[k].title}</span>)}
                <span><i className="sw hypercare-sw" />Hypercare (14 dage)</span>
                <span><i className="sw golive-sw" />Gennemført go-live</span>
                <span><i className="sw golive-sw planned" />Planlagt go-live</span>
              </div>
              <InquiryChart days={days} markers={markers} from={range.from} to={range.to} today={today} />
              {summary.total === 0 && <p className="muted small">Ingen henvendelser i det valgte tidsrum.</p>}
            </>
          )}
        </section>
      )}

      <section className="card table-card">
        <h3 className="pad-h">{isSupport ? 'Dine registreringer' : 'Henvendelser i tidsrummet'}</h3>
        <table className="table inq-table">
          <thead>
            <tr>
              <th>Dato</th><th>Specialist</th><th>Kat.</th><th>Site</th><th>Tid</th>
              {!isSupport && <th>Behandlet af</th>}
              <th>Registreret af</th><th>Note</th><th />
            </tr>
          </thead>
          <tbody>
            {list.map((q) => (
              <tr key={q.id}>
                <td data-label="Dato">{formatDate(q.inquiry_date)}</td>
                <td data-label="Specialist">{specialistName.get(q.specialist_id) || '–'}</td>
                <td data-label="Kategori"><CategoryTag k={q.category} /></td>
                <td data-label="Site">{(q.site_id && siteName.get(q.site_id)) || '–'}</td>
                <td data-label="Tid">{q.minutes != null ? `${q.minutes} min` : '–'}</td>
                {!isSupport && <td data-label="Behandlet af">{q.handled_by ? nameOf(q.handled_by) : '–'}</td>}
                <td data-label="Registreret af">{q.created_by ? nameOf(q.created_by) : '–'}</td>
                <td data-label="Note" className="inq-note-cell">{q.note || ''}</td>
                <td className="right">
                  {canChange(q) && (
                    <>
                      <button type="button" className="link-btn" onClick={() => setEditing(q)}>Ret</button>{' · '}
                      <button type="button" className="link-btn danger" onClick={() => remove(q)}>Slet</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr><td colSpan={9} className="muted">{loading ? 'Indlæser…' : isSupport ? 'Du har ikke registreret noget endnu.' : 'Ingen henvendelser med de valgte filtre.'}</td></tr>
            )}
          </tbody>
        </table>
      </section>

      {!isSupport && <SpecialistManager specialists={specialists} reload={load} />}
      {isSupport && <p className="muted small"><Link to="/adgangskode">Skift adgangskode</Link></p>}

      {editing && (
        <Modal title="Ret henvendelse" onClose={() => setEditing(null)}>
          <InquiryForm specialists={specialists} sites={siteOptions} initial={editing} onSubmit={save} onCancel={() => setEditing(null)} submitLabel="Gem" />
        </Modal>
      )}
    </div>
  );
}
