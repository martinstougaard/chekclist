// Logik for henvendelser og belastningsstatistik. Ren logik uden database (testet).

export const CATEGORIES = {
  A: { label: 'A', title: 'Burde vide det', hint: 'Basisviden fra SOP/guide eller oplæring' },
  B: { label: 'B', title: 'Svær', hint: 'Evt. behov for målrettet undervisning' },
  C: { label: 'C', title: 'Teknisk fejl', hint: 'Systemteknisk fejl hos os' },
};
export const CATEGORY_KEYS = Object.keys(CATEGORIES);

export const HYPERCARE_DAYS = 14;

const pad = (n) => String(n).padStart(2, '0');

/** Dato som YYYY-MM-DD i lokal tid. Tager både Date og tidsstempel/datostreng. */
export function dateKey(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = value instanceof Date ? value : new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const parseKey = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (key, n) => {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
};

/** Alle datoer fra og med `from` til og med `to`. */
export function dayRange(from, to) {
  const days = [];
  for (let k = from; k <= to && days.length < 800; k = addDays(k, 1)) days.push(k);
  return days;
}

/** Standardtidsrum: 1 måned tilbage og 1 uge frem. */
export function defaultRange(today = dateKey(new Date())) {
  const d = parseKey(today);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return { from: dateKey(d), to: addDays(today, 7) };
}

/**
 * Go-live-markeringer: gennemførte på den faktiske dato, planlagte på deadline.
 * Sites markeret "allerede live" og sites uden dato udelades.
 */
export function goLiveMarkers(sites, runs) {
  const finished = new Map(
    runs.filter((r) => r.kind === 'golive' && r.finished_at).map((r) => [r.site_id, r.finished_at])
  );
  const markers = [];
  for (const site of sites) {
    if (site.already_live) continue;
    if (finished.has(site.id)) {
      markers.push({ siteId: site.id, name: site.name, date: dateKey(finished.get(site.id)), done: true });
    } else if (site.deadline) {
      markers.push({ siteId: site.id, name: site.name, date: dateKey(site.deadline), done: false });
    }
  }
  return markers.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** Hypercare-perioden for en markering: de første 14 dage fra og med go-live-dagen. */
export const hypercareOf = (marker) => ({
  from: marker.date,
  to: addDays(marker.date, HYPERCARE_DAYS - 1),
});

/** Filtrér henvendelser. Tomme filtre ignoreres. */
export function applyFilters(inquiries, { from, to, category, specialistId, handledBy } = {}) {
  return inquiries.filter(
    (q) =>
      (!from || q.inquiry_date >= from) &&
      (!to || q.inquiry_date <= to) &&
      (!category || q.category === category) &&
      (!specialistId || q.specialist_id === specialistId) &&
      (!handledBy || q.handled_by === handledBy)
  );
}

/** Antal pr. dag og kategori for hver dag i tidsrummet. */
export function dailyCounts(inquiries, from, to) {
  const days = new Map(dayRange(from, to).map((d) => [d, { date: d, A: 0, B: 0, C: 0, total: 0 }]));
  for (const q of inquiries) {
    const row = days.get(q.inquiry_date);
    if (row && row[q.category] !== undefined) {
      row[q.category] += 1;
      row.total += 1;
    }
  }
  return [...days.values()];
}

/** Antal og procentandel pr. kategori. Procenterne er afrundet, så de summer til 100. */
export function summarize(inquiries) {
  const counts = Object.fromEntries(CATEGORY_KEYS.map((k) => [k, 0]));
  for (const q of inquiries) if (counts[q.category] !== undefined) counts[q.category] += 1;
  const total = CATEGORY_KEYS.reduce((n, k) => n + counts[k], 0);
  const raw = CATEGORY_KEYS.map((k) => ({ k, exact: total ? (counts[k] / total) * 100 : 0 }));
  const pct = Object.fromEntries(raw.map((r) => [r.k, Math.floor(r.exact)]));
  let left = total ? 100 - Object.values(pct).reduce((a, b) => a + b, 0) : 0;
  [...raw].sort((a, b) => b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact))).forEach((r) => {
    if (left > 0) {
      pct[r.k] += 1;
      left -= 1;
    }
  });
  return { total, ...Object.fromEntries(CATEGORY_KEYS.map((k) => [k, { n: counts[k], pct: pct[k] }])) };
}

/** Samlet tid brugt i minutter (kun hvor den er angivet) og antal med tid. */
export function minutesSummary(inquiries) {
  const withTime = inquiries.filter((q) => q.minutes != null);
  return { minutes: withTime.reduce((n, q) => n + q.minutes, 0), count: withTime.length };
}
