import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchPeople } from '../src/lib/match.js';
import { mergeDuplicates, summarizeArea, countRisk, byRisk, compactPeople } from '../src/lib/summary.js';

const people = {
  alana: { name: 'Alana Grant', active: true },
  mitch: { name: 'Mitch Davis', active: true },
};

test('matchPeople resolves "me" and "I" to the person asking', () => {
  assert.deepEqual(matchPeople(people, 'me', { selfId: 'mitch' }).matched, [{ id: 'mitch', name: 'Mitch Davis' }]);
  assert.deepEqual(matchPeople(people, 'Alana and I', { selfId: 'mitch' }).matched.map((m) => m.id), ['alana', 'mitch']);
  // Without knowing who is asking, "me" can't be resolved and must be clarified.
  assert.deepEqual(matchPeople(people, 'me').unknown, ['me']);
});

test('mergeDuplicates combines contributions to the same page found via different people', () => {
  const merged = mergeDuplicates([
    { id: 'p1', contributions: [['alana', 'pageCreated', '2026-01-01']] },
    { id: 'p1', contributions: [['mitch', 'pageLastEditor', '2026-02-01']] },
    { id: 'p2', contributions: [] },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].contributions.length, 2);
});

test('summaries keep the top three people and sort riskiest first', () => {
  const area = (id, riskLevel, itemCount) => ({
    id, name: id, source: 'jira', parentId: null, itemCount, riskLevel, riskReasons: [],
    experts: [1, 2, 3, 4].map((n) => ({ personId: `p${n}`, share: 0.25, counts: {}, topItems: [] })),
  });
  const s = summarizeArea(area('A', 'high', 5));
  assert.equal(s.top.length, 3);
  assert.equal(s.top[0].counts, undefined); // evidence stays in the per-area record
  const sorted = [area('low', 'low', 50), area('crit', 'critical', 3), area('high-big', 'high', 40), area('high-small', 'high', 4)].sort(byRisk);
  assert.deepEqual(sorted.map((a) => a.id), ['crit', 'high-big', 'high-small', 'low']);
  assert.deepEqual(countRisk(sorted), { critical: 1, high: 2, medium: 0, low: 1, insufficient: 0 });
});

test('compactPeople keeps photos only for people who appear in results', () => {
  const out = compactPeople({
    a: { name: 'A', avatarUrl: 'https://x/a.png', knowsAreas: 2, topExpertIn: [] },
    b: { name: 'B', avatarUrl: 'https://x/b.png', knowsAreas: 0, topExpertIn: [] },
  });
  assert.equal(out.a.avatarUrl, 'https://x/a.png');
  assert.equal(out.b.avatarUrl, null);
});

test('splitBySize keeps every part under the limit and loses nothing', async () => {
  const { splitBySize } = await import('../src/lib/summary.js');
  const list = Array.from({ length: 500 }, (_, i) => ({ id: i, text: 'x'.repeat(i % 50) }));
  const parts = splitBySize(list, 2_000);
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(JSON.stringify(p).length <= 2_000);
  assert.deepEqual(parts.flat(), list);
  assert.deepEqual(splitBySize([]), [[]]); // always at least one (empty) part
});

test('assembleIndex rebuilds areas and people from parts, ignoring leftovers', async () => {
  const { assembleIndex } = await import('../src/lib/summary.js');
  const index = { scanId: 's', summaryParts: 2, peopleParts: 1 };
  const summaries = [
    { key: 'snapshot:summary:1', value: [{ id: 'jira:B', key: 'snapshot:area:1' }] },
    { key: 'snapshot:summary:0', value: [{ id: 'jira:A', key: 'snapshot:area:0' }] },
    { key: 'snapshot:summary:2', value: [{ id: 'jira:OLD', key: 'snapshot:area:9' }] }, // from a bigger, older scan
  ];
  const people = [{ key: 'snapshot:people:0', value: [['alana', { name: 'Alana Grant' }]] }];
  const out = assembleIndex(index, summaries, people);
  assert.deepEqual(out.areas.map((a) => a.id), ['jira:A', 'jira:B']);
  assert.equal(out.areaKeys['jira:B'], 'snapshot:area:1');
  assert.equal(out.people.alana.name, 'Alana Grant');
  // An index saved before parts existed is returned as it is.
  const legacy = { areas: [{ id: 'x' }], people: {}, areaKeys: { x: 'k' } };
  assert.equal(assembleIndex(legacy, [], []), legacy);
});

test('diffRisk reports what got riskier, what improved and what is new', async () => {
  const { diffRisk } = await import('../src/lib/summary.js');
  const before = [
    { id: 'a', riskLevel: 'medium' }, { id: 'b', riskLevel: 'high' }, { id: 'c', riskLevel: 'low' }, { id: 'd', riskLevel: 'high' },
  ];
  const after = [
    { id: 'a', riskLevel: 'critical' }, { id: 'b', riskLevel: 'medium' }, { id: 'c', riskLevel: 'low' }, { id: 'd', riskLevel: 'high' },
    { id: 'e', riskLevel: 'high' }, { id: 'f', riskLevel: 'insufficient' },
  ];
  assert.deepEqual(diffRisk(before, after), { a: { from: 'medium', to: 'critical' }, b: { from: 'high', to: 'medium' }, e: { from: null, to: 'high' } });
  assert.deepEqual(diffRisk(null, after), {}); // first scan: nothing to compare
  assert.deepEqual(diffRisk([{ id: 'x', riskLevel: 'low' }], after), {}); // mostly new areas: no meaningful comparison
});
