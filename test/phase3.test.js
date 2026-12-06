import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKnowledgeMap } from '../src/lib/engine.js';
import { matchAreas, matchPeople } from '../src/lib/match.js';
import { buildHandoffPlan, taskSummary, taskDescription } from '../src/lib/handoff.js';
import { rankForIssue, normalizeForRanking } from '../src/lib/issue.js';

const NOW = Date.parse('2026-12-01T00:00:00Z');
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

const people = {
  alana: { name: 'Alana Grant', active: true },
  mitch: { name: 'Mitch Davis', active: true },
  max: { name: 'Max Taylor', active: true },
  maxine: { name: 'Maxine Lee', active: true },
  gone: { name: 'Former user', active: false },
};
const issue = (id, areas, contributions) => ({ id, kind: 'issue', title: `Issue ${id}`, url: `/browse/${id}`, areas, contributions });

// PLAT/Infrastructure: Alana only. PLAT/Web: Alana + Mitch. MPLAT: Max only.
const items = [
  ...[1, 2, 3, 4].map((n) => issue(`PLAT-${n}`, ['jira:PLAT', 'jira:PLAT/Infrastructure'], [['alana', 'resolvedAssignee', daysAgo(10)]])),
  ...[5, 6, 7].map((n) => issue(`PLAT-${n}`, ['jira:PLAT', 'jira:PLAT/Web'], [
    ['alana', 'resolvedAssignee', daysAgo(10)],
    ['mitch', 'resolvedAssignee', daysAgo(10)],
  ])),
  ...[1, 2, 3].map((n) => issue(`MPLAT-${n}`, ['jira:MPLAT'], [['max', 'resolvedAssignee', daysAgo(10)]])),
];
const meta = {
  'jira:PLAT': { name: 'Platform Development', source: 'jira' },
  'jira:PLAT/Infrastructure': { name: 'Infrastructure', source: 'jira', parentId: 'jira:PLAT' },
  'jira:PLAT/Web': { name: 'Web', source: 'jira', parentId: 'jira:PLAT' },
  'jira:MPLAT': { name: 'Mobile Platform', source: 'jira' },
};
const map = buildKnowledgeMap(items, people, meta, { now: NOW });

test('matchAreas finds areas by partial and multi-word names', () => {
  assert.equal(matchAreas(map, 'infra')[0].id, 'jira:PLAT/Infrastructure');
  assert.equal(matchAreas(map, 'Who knows the mobile platform?')[0].id, 'jira:MPLAT');
  assert.equal(matchAreas(map, 'platform development')[0].id, 'jira:PLAT');
  assert.deepEqual(matchAreas(map, 'the team'), []);
});

test('matchPeople resolves first names, full names and lists, and flags ambiguity', () => {
  const r = matchPeople(people, 'Alana and mitch davis');
  assert.deepEqual(r.matched.map((m) => m.id), ['alana', 'mitch']);

  const amb = matchPeople(people, 'Max');
  assert.equal(amb.matched.length, 0); // "Max" matches Max Taylor and Maxine Lee
  assert.equal(amb.ambiguous[0].candidates.length, 2);

  assert.deepEqual(matchPeople(people, 'Max Taylor').matched.map((m) => m.id), ['max']);
  assert.deepEqual(matchPeople(people, 'Bob').unknown, ['Bob']);
  assert.equal(matchPeople(people, 'Former').matched.length, 0); // deactivated people aren't matched
});

test('buildHandoffPlan proposes a handoff per exposed area, with a backup from the parent space', () => {
  const plan = buildHandoffPlan(map, ['alana']);
  const infra = plan.tasks.find((t) => t.areaId === 'jira:PLAT/Infrastructure');
  assert.ok(infra, 'Infrastructure should need a handoff');
  assert.equal(infra.coverage, 'uncovered');
  assert.equal(infra.holderId, 'alana');
  assert.equal(infra.backupId, 'mitch'); // nobody else knows Infrastructure; Mitch knows Platform Development
  assert.equal(infra.parentName, 'Platform Development');
  assert.ok(infra.items.length > 0);
  assert.ok(!plan.tasks.some((t) => t.areaId === 'jira:MPLAT'), 'Alana has nothing to hand off in Mobile Platform');
});

test('handoff task text names the people and links the evidence', () => {
  const [task] = buildHandoffPlan(map, ['alana']).tasks.filter((t) => t.areaId === 'jira:PLAT/Infrastructure');
  assert.equal(taskSummary(task, people), 'Knowledge handoff: Infrastructure (Platform Development) — Alana Grant → Mitch Davis');

  const doc = taskDescription(task, people, 'https://example.atlassian.net');
  const json = JSON.stringify(doc);
  assert.equal(doc.type, 'doc');
  assert.match(json, /Pair Mitch Davis with Alana Grant/);
  assert.match(json, /https:\/\/example\.atlassian\.net\/browse\/PLAT-/);
});

test('rankForIssue suggests component experts, lists people already on the item, never the viewer', () => {
  const normalized = normalizeForRanking({
    key: 'PLAT-99',
    fields: {
      summary: 'Load balancer flapping',
      project: { key: 'PLAT' },
      components: [{ name: 'Web' }],
      assignee: { accountId: 'mitch', displayName: 'Mitch Davis', accountType: 'atlassian' },
      reporter: { accountId: 'max', displayName: 'Max Taylor', accountType: 'atlassian' },
      comment: { comments: [{ author: { accountId: 'bot', displayName: 'Automation for Jira', accountType: 'app' } }] },
    },
  });
  assert.deepEqual(normalized.participants.map((p) => p.personId), ['mitch', 'max']);

  const ranked = rankForIssue(map, normalized, 'max');
  assert.deepEqual(ranked.areas.map((a) => a.id), ['jira:PLAT/Web', 'jira:PLAT']);
  assert.equal(ranked.experts[0].personId, 'alana'); // Mitch is already on it, Max is the viewer
  assert.ok(!ranked.experts.some((e) => ['mitch', 'max'].includes(e.personId)));
  assert.deepEqual(ranked.onThisItem.map((p) => p.personId), ['mitch']);
  assert.equal(ranked.onThisItem[0].knows.areaId, 'jira:PLAT/Web');
});

test('handoffs go to their own Jira space when possible, and keep valid picked backups', async () => {
  const { assignProjects, applyBackups } = await import('../src/lib/handoff.js');
  const tasks = [
    { areaId: 'jira:PLAT/Web', backupId: 'mitch' },
    { areaId: 'jira:LEGAL', backupId: null },
    { areaId: 'conf:ENG', backupId: null },
  ];
  const placed = assignProjects(tasks, ['PLAT', 'OPS'], 'OPS');
  assert.deepEqual(placed.map((t) => t.projectKey), ['PLAT', 'OPS', 'OPS']); // LEGAL isn't creatable; Confluence falls back
  const backed = applyBackups(tasks, { 'jira:LEGAL': 'max', 'conf:ENG': 'gone', 'jira:PLAT/Web': 'alana' }, people, ['alana']);
  assert.equal(backed[1].backupId, 'max'); // a valid pick
  assert.equal(backed[2].backupId, null); // deactivated people can't be backups
  assert.equal(backed[0].backupId, 'mitch'); // someone who is away can't be a backup
});

test('rankForSpace pairs a Confluence space with the same team’s Jira space', async () => {
  const { rankForSpace } = await import('../src/lib/space.js');
  const items = [1, 2, 3, 4].map((n) => ({ id: `p${n}`, kind: 'page', title: `Page ${n}`, url: '#', areas: ['conf:PLAT'], contributions: [['max', 'pageCreated', daysAgo(10)]] }));
  const jira = [1, 2, 3].map((n) => issue(`PLAT-${n}`, ['jira:PLAT'], [['mitch', 'resolvedAssignee', daysAgo(5)]]));
  const m = buildKnowledgeMap([...items, ...jira], people, { 'conf:PLAT': { name: 'Platform', source: 'confluence' }, 'jira:PLAT': { name: 'Platform', source: 'jira' } }, { now: NOW });
  const r = rankForSpace(m, 'PLAT', 'alana');
  assert.deepEqual(r.related.map((a) => a.id), ['jira:PLAT']);
  assert.deepEqual(r.experts.map((e) => e.personId).sort(), ['max', 'mitch']);
  assert.equal(rankForSpace(m, 'NOPE', 'alana'), null);
  assert.equal(rankForSpace(m, 'PLAT', 'max').experts.some((e) => e.personId === 'max'), false); // never suggest the viewer
});
