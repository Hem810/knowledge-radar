import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  busFactor,
  recency,
  buildKnowledgeMap,
  simulateAbsence,
  whoToAsk,
  describeCounts,
  DEFAULTS,
} from '../src/lib/engine.js';

const NOW = Date.parse('2026-12-01T00:00:00Z');
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

const people = {
  alana: { name: 'Alana Grant', active: true },
  mitch: { name: 'Mitch Davis', active: true },
  jen: { name: 'Jennifer Evans', active: true },
  gone: { name: 'Former user', active: false },
};

const issue = (id, areas, contributions) => ({ id, kind: 'issue', title: `Issue ${id}`, url: `/browse/${id}`, areas, contributions });

test('busFactor counts people needed to reach half the knowledge', () => {
  assert.equal(busFactor([0.8, 0.1, 0.1]), 1);
  assert.equal(busFactor([0.3, 0.3, 0.2, 0.2]), 2);
  assert.equal(busFactor([0.2, 0.2, 0.2, 0.2, 0.2]), 3);
  assert.equal(busFactor([0.5, 0.5]), 1);
});

test('recency halves after the half-life and never drops below the floor', () => {
  assert.equal(recency(daysAgo(0), NOW), 1);
  assert.ok(Math.abs(recency(daysAgo(365), NOW) - 0.5) < 1e-9);
  assert.equal(recency(daysAgo(5000), NOW), DEFAULTS.recencyFloor);
  assert.equal(recency('not a date', NOW), DEFAULTS.recencyFloor);
});

test('one dominant person makes an area critical, with a plain-language reason', () => {
  const items = [1, 2, 3, 4].map((n) => issue(`PLAT-${n}`, ['jira:PLAT', 'jira:PLAT/Infra'], [['alana', 'resolvedAssignee', daysAgo(10)]]));
  items.push(issue('PLAT-5', ['jira:PLAT'], [['mitch', 'comment', daysAgo(10)]]));
  const map = buildKnowledgeMap(items, people, { 'jira:PLAT/Infra': { name: 'Infrastructure', source: 'jira' } }, { now: NOW });

  const infra = map.areas['jira:PLAT/Infra'];
  assert.equal(infra.name, 'Infrastructure');
  assert.equal(infra.busFactor, 1);
  assert.equal(infra.riskLevel, 'critical');
  assert.equal(infra.experts[0].personId, 'alana');
  assert.equal(infra.experts[0].share, 1);
  assert.match(infra.riskReasons[0], /Alana Grant holds 100%/);
  assert.ok(infra.riskReasons.some((r) => /No one else/.test(r)));

  // Mitch's comment only touches the project-level area.
  assert.equal(map.areas['jira:PLAT'].experts[1].personId, 'mitch');
});

test('a single expert on a quiet area is high, and on a dormant area medium', () => {
  const quiet = [1, 2, 3, 4].map((n) => issue(`Q-${n}`, ['jira:Q'], [['alana', 'resolvedAssignee', daysAgo(250)]]));
  const dormant = [1, 2, 3, 4].map((n) => issue(`D-${n}`, ['jira:D'], [['alana', 'resolvedAssignee', daysAgo(400)]]));
  const map = buildKnowledgeMap([...quiet, ...dormant], people, {}, { now: NOW });

  assert.equal(map.areas['jira:Q'].riskLevel, 'high');
  assert.ok(map.areas['jira:Q'].riskReasons.some((r) => /quiet lately/.test(r)));

  assert.equal(map.areas['jira:D'].busFactor, 1);
  assert.equal(map.areas['jira:D'].riskLevel, 'medium');
  assert.ok(map.areas['jira:D'].riskReasons.some((r) => /dormant/i.test(r)));
});

test('a departed top expert is flagged as knowledge that already left', () => {
  const items = [1, 2, 3].map((n) => issue(`HR-${n}`, ['jira:HR'], [
    ['gone', 'resolvedAssignee', daysAgo(30)],
    ['jen', 'comment', daysAgo(30)],
  ]));
  const map = buildKnowledgeMap(items, people, {}, { now: NOW });
  const hr = map.areas['jira:HR'];
  assert.equal(hr.riskLevel, 'critical');
  assert.match(hr.riskReasons[0], /has left/);
});

test('areas with too little activity are marked insufficient, not risky', () => {
  const map = buildKnowledgeMap([issue('X-1', ['jira:X'], [['alana', 'reporter', daysAgo(1)]])], people, {}, { now: NOW });
  assert.equal(map.areas['jira:X'].riskLevel, 'insufficient');
});

test('spread-out knowledge is low risk', () => {
  const items = [];
  ['alana', 'mitch', 'jen'].forEach((who, i) => {
    for (let n = 0; n < 3; n++) items.push(issue(`W-${i}${n}`, ['jira:W'], [[who, 'resolvedAssignee', daysAgo(20)]]));
  });
  const map = buildKnowledgeMap(items, people, {}, { now: NOW });
  assert.equal(map.areas['jira:W'].busFactor, 2);
  assert.equal(map.areas['jira:W'].riskLevel, 'medium');
});

test('a single noisy item is capped so it cannot dominate an area', () => {
  const noisy = issue('N-1', ['jira:N'], Array.from({ length: 40 }, () => ['mitch', 'comment', daysAgo(1)]));
  const solid = [2, 3, 4].map((n) => issue(`N-${n}`, ['jira:N'], [['alana', 'resolvedAssignee', daysAgo(1)]]));
  const map = buildKnowledgeMap([noisy, ...solid], people, {}, { now: NOW });
  const [top] = map.areas['jira:N'].experts;
  assert.equal(top.personId, 'alana');
});

test('contributions from unknown accounts (bots) are ignored', () => {
  const items = [1, 2, 3].map((n) => issue(`B-${n}`, ['jira:B'], [
    ['automation-bot', 'update', daysAgo(1)],
    ['alana', 'comment', daysAgo(1)],
  ]));
  const map = buildKnowledgeMap(items, people, {}, { now: NOW });
  assert.deepEqual(map.areas['jira:B'].experts.map((e) => e.personId), ['alana']);
});

test('simulateAbsence finds areas left with nobody, and suggests a backup where possible', () => {
  const items = [
    ...[1, 2, 3].map((n) => issue(`A-${n}`, ['jira:A'], [['alana', 'resolvedAssignee', daysAgo(5)]])),
    ...[1, 2, 3].map((n) => issue(`B-${n}`, ['jira:B'], [
      ['alana', 'resolvedAssignee', daysAgo(5)],
      ['mitch', 'resolvedAssignee', daysAgo(5)],
    ])),
  ];
  const map = buildKnowledgeMap(items, people, { 'jira:A': { name: 'Area A' } }, { now: NOW });
  const sim = simulateAbsence(map, ['alana']);

  assert.equal(sim.summary.uncovered, 1);
  assert.equal(sim.impacted[0].areaId, 'jira:A');
  assert.equal(sim.impacted[0].coverage, 'uncovered');
  assert.equal(sim.impacted[0].backup, null);

  const b = sim.impacted.find((i) => i.areaId === 'jira:B');
  assert.equal(b.coverage, 'covered');
  assert.equal(b.backup.personId, 'mitch');
});

test('whoToAsk ranks across areas, skips the asker and people who left', () => {
  const items = [1, 2, 3].map((n) => issue(`C-${n}`, ['jira:C', 'jira:C/Web'], [
    ['mitch', 'resolvedAssignee', daysAgo(5)],
    ['jen', 'comment', daysAgo(5)],
    ['gone', 'resolvedAssignee', daysAgo(5)],
  ]));
  const map = buildKnowledgeMap(items, people, {}, { now: NOW });
  const ranked = whoToAsk(map, ['jira:C/Web', 'jira:C'], { exclude: ['jen'] });
  assert.deepEqual(ranked.map((r) => r.personId), ['mitch']);
  assert.equal(ranked[0].via.length, 2);
});

test('describeCounts lists the strongest evidence first', () => {
  assert.equal(describeCounts({ comment: 6, resolvedAssignee: 14, pageCreated: 1 }), '14 resolved work items · 6 comments · 1 page written');
});
