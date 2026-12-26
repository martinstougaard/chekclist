import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dateKey, addDays, dayRange, defaultRange, goLiveMarkers, hypercareOf,
  applyFilters, dailyCounts, summarize, minutesSummary,
} from './inquiries.js';

const q = (date, category, extra = {}) => ({ inquiry_date: date, category, specialist_id: 's1', handled_by: null, minutes: null, ...extra });

test('datohjælpere', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.deepEqual(dayRange('2026-12-30', '2027-01-01'), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.equal(dateKey('2026-12-24'), '2026-12-24');
  assert.equal(dateKey(new Date(2026, 11, 24, 23, 59)), '2026-12-24');
});

test('standardtidsrum: 1 måned tilbage og 1 uge frem', () => {
  assert.deepEqual(defaultRange('2026-12-24'), { from: '2026-11-24', to: '2026-12-31' });
  assert.deepEqual(defaultRange('2026-03-31'), { from: '2026-02-28', to: '2026-04-07' }); // kortere måned
  assert.deepEqual(defaultRange('2026-01-15'), { from: '2025-12-15', to: '2026-01-22' });
});

test('go-live-markeringer: faktisk dato, ellers deadline; "allerede live" udelades', () => {
  const sites = [
    { id: 'a', name: 'Aalborg', deadline: '2026-12-01', already_live: false },
    { id: 'b', name: 'Odense', deadline: '2026-12-05', already_live: false },
    { id: 'c', name: 'Gammelt', deadline: '2026-01-01', already_live: true },
    { id: 'd', name: 'Uden dato', deadline: null, already_live: false },
    { id: 'e', name: 'Tech kun', deadline: '2026-12-28', already_live: false },
  ];
  const runs = [
    { site_id: 'a', kind: 'golive', finished_at: new Date(2026, 11, 3, 14, 0).toISOString() }, // udskudt til 3.
    { site_id: 'c', kind: 'golive', finished_at: new Date(2026, 10, 1).toISOString() },
    { site_id: 'b', kind: 'golive', finished_at: null }, // i gang
    { site_id: 'e', kind: 'technical', finished_at: new Date(2026, 11, 10).toISOString() },
  ];
  assert.deepEqual(goLiveMarkers(sites, runs), [
    { siteId: 'a', name: 'Aalborg', date: '2026-12-03', done: true },
    { siteId: 'b', name: 'Odense', date: '2026-12-05', done: false },
    { siteId: 'e', name: 'Tech kun', date: '2026-12-28', done: false },
  ]);
});

test('hypercare: 14 dage fra go-live-dagen', () => {
  assert.deepEqual(hypercareOf({ date: '2026-12-03' }), { from: '2026-12-03', to: '2026-12-16' });
  assert.equal(dayRange(...Object.values(hypercareOf({ date: '2026-12-03' }))).length, 14);
});

test('filtre og daglige antal', () => {
  const list = [
    q('2026-12-01', 'A'), q('2026-12-01', 'B'), q('2026-12-02', 'C', { specialist_id: 's2', handled_by: 'u1' }),
    q('2026-11-30', 'A'), q('2026-12-09', 'A'),
  ];
  assert.equal(applyFilters(list, { from: '2026-12-01', to: '2026-12-02' }).length, 3);
  assert.equal(applyFilters(list, { category: 'A' }).length, 3);
  assert.equal(applyFilters(list, { specialistId: 's2' }).length, 1);
  assert.equal(applyFilters(list, { handledBy: 'u1' }).length, 1);
  const days = dailyCounts(list, '2026-12-01', '2026-12-03');
  assert.deepEqual(days.map((d) => d.total), [2, 1, 0]);
  assert.deepEqual(days[0], { date: '2026-12-01', A: 1, B: 1, C: 0, total: 2 });
});

test('procentopsummering summer altid til 100', () => {
  const s = summarize([q('d', 'A'), q('d', 'A'), q('d', 'B')]);
  assert.equal(s.total, 3);
  assert.equal(s.A.n, 2);
  assert.equal(s.A.pct + s.B.pct + s.C.pct, 100);
  assert.equal(s.A.pct, 67);
  const third = summarize([q('d', 'A'), q('d', 'B'), q('d', 'C')]);
  assert.equal(third.A.pct + third.B.pct + third.C.pct, 100);
  const none = summarize([]);
  assert.equal(none.total, 0);
  assert.equal(none.A.pct, 0);
});

test('tid brugt tæller kun hvor den er angivet', () => {
  assert.deepEqual(minutesSummary([q('d', 'A', { minutes: 15 }), q('d', 'B'), q('d', 'C', { minutes: 30 })]), { minutes: 45, count: 2 });
});
