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
