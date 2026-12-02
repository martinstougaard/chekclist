import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTree,
  indexProgress,
  rawTaskStats,
  taskState,
  finish,
  siteStats,
  withSiteTasks,
  appliesTo,
  overallState,
  canCompleteParent,
  indexStamps,
  openAssigned,
} from './progress.js';

const structure = {
  sections: [
    { id: 'sB', title: 'B', position: 2 },
    { id: 'sA', title: 'A', position: 1 },
  ],
  tasks: [
    { id: 't1', section_id: 'sA', title: 'Ret settings', position: 1 },
    { id: 't2', section_id: 'sA', title: 'Opret lokation', position: 2 },
    { id: 't3', section_id: 'sB', title: 'Godkend', position: 1 },
  ],
  subtasks: [
    { id: 'u2', task_id: 't1', title: 'Anden', position: 2 },
    { id: 'u1', task_id: 't1', title: 'Første', position: 1 },
  ],
};
const tree = buildTree(structure);
const row = (env, key, status) => ({
  environment: env,
  status,
  task_id: key.startsWith('t') ? key : null,
  subtask_id: key.startsWith('u') ? key : null,
  site_task_id: key.startsWith('x') ? key : null,
});

test('træet sorteres efter position', () => {
  assert.deepEqual(tree.map((s) => s.id), ['sA', 'sB']);
  assert.deepEqual(tree[0].tasks.map((t) => t.id), ['t1', 't2']);
  assert.deepEqual(tree[0].tasks[0].subtasks.map((s) => s.id), ['u1', 'u2']);
});

test('tomt site: 0 % og intet er færdigt', () => {
  const s = siteStats(tree, []);
  // pr. miljø: t1 (overskrift), u1, u2, t2, t3 = 5 trin
  assert.equal(s.test.total, 5);
  assert.equal(s.total.total, 10);
  assert.equal(s.total.pct, 0);
});

test('ingen opgaver giver 0 %, ikke 100 %', () => {
  assert.equal(siteStats([], []).total.pct, 0);
});

test('sidste underopgave gør ikke opgaven færdig – overskriften skal krydses af selv', () => {
  const t1 = tree[0].tasks[0];
  let idx = indexProgress([row('test', 'u1', 'done')]);
  assert.equal(overallState(t1, 'test', idx), 'partial');
  assert.equal(canCompleteParent(t1, 'test', idx), false);
  idx = indexProgress([row('test', 'u1', 'done'), row('test', 'u2', 'na')]);
  assert.equal(canCompleteParent(t1, 'test', idx), true);
  assert.equal(overallState(t1, 'test', idx), 'partial'); // ikke færdig endnu
  assert.equal(siteStats(tree, [row('test', 'u1', 'done'), row('test', 'u2', 'na')]).test.pct, 25); // 1 af 4 (u2 na)
  idx = indexProgress([row('test', 'u1', 'done'), row('test', 'u2', 'na'), row('test', 't1', 'done')]);
  assert.equal(overallState(t1, 'test', idx), 'done');
  idx = indexProgress([row('test', 't1', 'na')]);
  assert.equal(overallState(t1, 'test', idx), 'na');
});

test('test og produktion tælles hver for sig', () => {
  const s = siteStats(tree, [row('test', 'u1', 'done'), row('test', 'u2', 'done')]);
  assert.equal(s.test.done, 2);
  assert.equal(s.prod.done, 0);
  assert.equal(s.test.pct, 40);
  assert.equal(s.total.pct, 20);
});

test('irrelevante trin tæller ikke med i nævneren', () => {
  const rows = [
    row('test', 'u1', 'done'),
    row('test', 'u2', 'na'),
    row('test', 't1', 'done'),
    row('test', 't2', 'na'),
    row('test', 't3', 'done'),
  ];
  const s = siteStats(tree, rows);
  assert.equal(s.test.base, 3);
  assert.equal(s.test.pct, 100);
});

test('99 % rundes ned, så 100 % kun vises når alt er færdigt', () => {
  assert.equal(finish({ done: 199, na: 0, total: 200 }).pct, 99);
  assert.equal(finish({ done: 200, na: 0, total: 200 }).pct, 100);
});

test('hvis alt er irrelevant, er miljøet færdigt', () => {
  assert.equal(finish({ done: 0, na: 3, total: 3 }).pct, 100);
});

test('opgave uden underopgaver bruger sin egen status', () => {
  const t2 = tree[0].tasks[1];
  const idx = indexProgress([row('prod', 't2', 'done')]);
  assert.equal(taskState(rawTaskStats(t2, 'prod', idx)), 'done');
  assert.equal(taskState(rawTaskStats(t2, 'test', idx)), 'open');
});

// ---------- Ekstra opgaver på ét site ----------
const extras = [
  { id: 'x2', site_id: 'S', title: 'Kun produktion', environments: 'prod', position: 2 },
  { id: 'x1', site_id: 'S', title: 'Begge steder', environments: 'both', position: 1 },
  { id: 'x3', site_id: 'S', title: 'Kun test', environments: 'test', position: 3 },
];

test('ekstra opgaver lægges som sidste sektion, sorteret efter position', () => {
  const t = withSiteTasks(tree, extras);
  assert.equal(t.length, tree.length + 1);
  const last = t[t.length - 1];
  assert.equal(last.extra, true);
  assert.deepEqual(last.tasks.map((x) => x.id), ['x1', 'x2', 'x3']);
  assert.equal(withSiteTasks(tree, []), tree);
});

test('ekstra opgaver tæller kun i de miljøer, de gælder i', () => {
  assert.equal(appliesTo(extras[0], 'test'), false);
  assert.equal(appliesTo(extras[0], 'prod'), true);
  const s = siteStats(withSiteTasks(tree, extras), []);
  // test: 5 standardtrin + x1 + x3 = 7, prod: 5 + x1 + x2 = 7
  assert.equal(s.test.total, 7);
  assert.equal(s.prod.total, 7);
  assert.equal(s.total.total, 14);
});

test('afkrydsning af ekstra opgave tæller kun i det miljø, den er sat i', () => {
  const t = withSiteTasks(tree, extras);
  const s = siteStats(t, [row('test', 'x1', 'done')]);
  assert.equal(s.test.done, 1);
  assert.equal(s.prod.done, 0);
});

test('en ekstra opgave kun for produktion påvirker ikke test', () => {
  const t = withSiteTasks(tree, [extras[0]]);
  const before = siteStats(tree, []).test;
  const after = siteStats(t, []).test;
  assert.deepEqual(after, before);
  assert.equal(siteStats(t, []).prod.total, before.total + 1);
});

test('ekstra opgave markeret irrelevant tæller ikke med', () => {
  const t = withSiteTasks(tree, [extras[1]]);
  const s = siteStats(t, [row('test', 'x1', 'na')]);
  assert.equal(s.test.base, 5);
  assert.equal(s.test.na, 1);
});

test('en standardopgave og en ekstra opgave med samme id blandes ikke sammen', () => {
  const t = withSiteTasks(tree, [{ id: 't2', site_id: 'S', title: 'Samme id som standardopgave', environments: 'both', position: 1 }]);
  const extra = t[t.length - 1].tasks[0];
  const standard = tree[0].tasks[1]; // også id 't2'
  // afkrydsning af standardopgaven t2 i test
  let idx = indexProgress([row('test', 't2', 'done')]);
  assert.equal(taskState(rawTaskStats(standard, 'test', idx)), 'done');
  assert.equal(taskState(rawTaskStats(extra, 'test', idx)), 'open');
  // og omvendt: afkrydsning af den ekstra opgave
  idx = indexProgress([{ environment: 'test', status: 'done', task_id: null, subtask_id: null, site_task_id: 't2' }]);
  assert.equal(taskState(rawTaskStats(extra, 'test', idx)), 'done');
  assert.equal(taskState(rawTaskStats(standard, 'test', idx)), 'open');
});

// ---------- Miljø pr. standardopgave og tildeling ----------
import { indexAssignments, assigneeOf, assignedTo } from './progress.js';

test('standardopgave kun til test tæller ikke i produktion', () => {
  const tree = buildTree({
    sections: [{ id: 'sec', title: 'S', position: 1 }],
    tasks: [
      { id: 'a', section_id: 'sec', title: 'Begge', position: 1, environments: 'both' },
      { id: 'b', section_id: 'sec', title: 'Kun test', position: 2, environments: 'test' },
      { id: 'c', section_id: 'sec', title: 'Uden værdi (gammel)', position: 3 },
    ],
    subtasks: [{ id: 's1', task_id: 'b', title: 'Under', position: 1 }],
  });
  const st = siteStats(tree, []);
  assert.equal(st.test.total, 4); // a, b, s1 (under b), c
  assert.equal(st.prod.total, 2); // a, c – b og dens underopgave tæller ikke
  const rows = [{ environment: 'test', subtask_id: 's1', status: 'done' }];
  assert.equal(siteStats(tree, rows).test.done, 1);
  assert.equal(siteStats(tree, rows).prod.done, 0);
});

test('tildeling pr. miljø og underopgave', () => {
  const task = { id: 't', subtasks: [{ id: 's1' }, { id: 's2' }] };
  const leaf = { id: 'l', subtasks: [] };
  const a = indexAssignments([
    { environment: 'test', subtask_id: 's1', user_id: 'u1' },
    { environment: 'test', subtask_id: 's2', user_id: 'u1' },
    { environment: 'test', task_id: 't', user_id: 'u1' },
    { environment: 'prod', subtask_id: 's1', user_id: 'u2' },
    { environment: 'prod', task_id: 'l', user_id: 'u2' },
  ]);
  assert.equal(assigneeOf(task, 'test', a), 'u1');
  assert.equal(assigneeOf(task, 'prod', a), 'mixed'); // kun s1 tildelt
  assert.equal(assigneeOf(leaf, 'test', a), '');
  assert.equal(assigneeOf(leaf, 'prod', a), 'u2');
  assert.equal(assignedTo(task, 'prod', a, 'u2'), true);
  assert.equal(assignedTo(task, 'test', a, 'u2'), false);
});

test('stempel: hvem og hvornår, uanset tildeling', () => {
  const st = indexStamps([
    { environment: 'test', task_id: 't1', status: 'done', updated_by: 'u9', updated_at: '2026-11-28T10:00:00Z' },
    { environment: 'prod', subtask_id: 'u1', status: 'na', updated_by: null, updated_at: null },
  ]);
  assert.deepEqual(st.get('test:t:t1'), { by: 'u9', at: '2026-11-28T10:00:00Z' });
  assert.deepEqual(st.get('prod:s:u1'), { by: null, at: null });
  assert.equal(st.get('test:t:t2'), undefined);
});

test('mine åbne opgaver: kun åbne trin tildelt mig, i miljøer hvor opgaven gælder', () => {
  const tr = buildTree({
    sections: [{ id: 'sec', title: 'S', position: 1 }],
    tasks: [
      { id: 'a', section_id: 'sec', title: 'A', position: 1, environments: 'both' },
      { id: 'b', section_id: 'sec', title: 'B', position: 2, environments: 'test' },
    ],
    subtasks: [{ id: 's1', task_id: 'a', title: 'A1', position: 1 }, { id: 's2', task_id: 'a', title: 'A2', position: 2 }],
  });
  const asg = indexAssignments([
    { environment: 'test', subtask_id: 's1', user_id: 'me' },
    { environment: 'test', subtask_id: 's2', user_id: 'other' },
    { environment: 'test', task_id: 'b', user_id: 'me' },
    { environment: 'prod', task_id: 'b', user_id: 'me' }, // gælder ikke i produktion
    { environment: 'prod', task_id: 'a', user_id: 'me' },
  ]);
  const idx = indexProgress([{ environment: 'test', task_id: 'b', status: 'done' }]);
  const test = openAssigned(tr, 'test', idx, asg, 'me');
  assert.deepEqual(test.map((x) => x.task.id), ['a']); // b er udført
  assert.deepEqual(test[0].open.map((s) => s.id), ['s1']);
  assert.deepEqual(openAssigned(tr, 'prod', idx, asg, 'me').map((x) => x.task.id), ['a']);
  assert.equal(openAssigned(tr, 'test', idx, asg, 'nobody').length, 0);
});
