/**
 * Rovo agent actions.
 *
 * Each action returns compact, evidence-backed data; the Knowledge Radar agent turns it
 * into an answer. Everything runs as the person chatting, and only areas they can see
 * are used — model-supplied inputs are never trusted for access decisions.
 */
import api, { route } from '@forge/api';
import { describeCounts, simulateAbsence, riskRank } from './lib/engine.js';
import { loadVisibleMap } from './lib/snapshot.js';
import { matchAreas, matchPeople } from './lib/match.js';
import { fetchIssueForRanking, rankForIssue } from './lib/issue.js';
import { buildHandoffPlan, createHandoffIssues } from './lib/handoff.js';

const NO_SCAN = {
  message:
    'Knowledge Radar has not scanned this site yet. Ask the user to open Jira → Apps → Knowledge Radar and click "Run first scan" (it takes a minute or two).',
};
const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const pct = (x) => `${Math.round(x * 100)}%`;

/** Inputs and context can arrive in slightly different shapes; normalize them. */
function unpack(payload = {}, context) {
  const ctx = context || payload.context || {};
  return {
    inputs: payload,
    accountId: ctx.principal?.accountId || ctx.accountId || payload.context?.accountId || null,
    issueKey: ctx.jira?.issueKey || payload.context?.jira?.issueKey || null,
  };
}

let baseUrlCache;
async function siteUrl() {
  if (baseUrlCache) return baseUrlCache;
  const res = await api.asUser().requestJira(route`/rest/api/3/serverInfo`);
  baseUrlCache = res.ok ? (await res.json()).baseUrl : '';
  return baseUrlCache;
}
const absolute = (base, url) => (!url ? null : url.startsWith('http') ? url : `${base}${url}`);

function describePerson(map, id) {
  const p = map.people[id];
  if (!p) return { name: 'Unknown person' };
  if (p.active === false) return { name: 'a former teammate', active: false };
  return { name: p.name, teams: p.teams || [] };
}

function describeExpert(map, base, e) {
  return {
    ...describePerson(map, e.personId),
    shareOfAreaKnowledge: pct(e.share),
    evidence: describeCounts(e.counts, 4),
    lastActive: e.lastActive,
    examples: (e.topItems || []).map((it) => ({ title: it.kind === 'issue' ? `${it.id} ${it.title}` : it.title, url: absolute(base, it.url) })),
  };
}

function describeArea(map, base, area, { experts = 3 } = {}) {
  return {
    area: area.name,
    kind: area.source === 'confluence' ? 'Confluence space' : area.parentId ? `component of ${map.areas[area.parentId]?.name || area.parentId}` : 'Jira space',
    risk: area.riskLevel,
    busFactor: area.busFactor,
    why: area.riskReasons,
    bestPeopleToAsk: area.experts
      .filter((e) => map.people[e.personId]?.active !== false)
      .slice(0, experts)
      .map((e) => describeExpert(map, base, e)),
    formerTeammatesWhoKnewIt: area.experts.filter((e) => map.people[e.personId]?.active === false).length,
  };
}

/** GET — who should I ask about <topic> / this work item? */
export async function findExperts(payload, context) {
  const { inputs, accountId, issueKey: contextIssue } = unpack(payload, context);
  const map = await loadVisibleMap();
  if (!map) return NO_SCAN;
  const base = await siteUrl();

  const issueKey = [inputs.issueKey, contextIssue].find((k) => k && ISSUE_KEY.test(String(k).trim().toUpperCase()));
  if (issueKey && !inputs.topic) {
    const issue = await fetchIssueForRanking(String(issueKey).trim().toUpperCase());
    const ranking = rankForIssue(map, issue, accountId);
    return {
      workItem: `${issue.key} ${issue.summary}`,
      areas: ranking.areas.map((a) => ({ area: a.name, risk: a.riskLevel, busFactor: a.busFactor, why: a.riskReasons })),
      bestPeopleToAsk: ranking.experts.map((x) => ({
        ...describePerson(map, x.personId),
        why: x.via.map((v) => `${pct(v.share)} of ${map.areas[v.areaId]?.name} knowledge (${describeCounts(v.counts, 3)})`).join('; '),
      })),
      alreadyOnThisWorkItem: ranking.onThisItem.map((p) => ({ ...describePerson(map, p.personId), roles: p.roles })),
    };
  }

  const matches = matchAreas(map, inputs.topic || '', { limit: 3 });
  if (!matches.length) {
    return {
      message: `No area matched "${inputs.topic}". Ask the user which of these they mean.`,
      knownAreas: Object.values(map.areas)
        .filter((a) => a.riskLevel !== 'insufficient')
        .sort((a, b) => b.itemCount - a.itemCount)
        .slice(0, 30)
        .map((a) => a.name),
    };
  }
  return { matches: matches.map((a) => describeArea(map, base, a)) };
}

/** GET — where does knowledge rest on one person (or on someone who left)? */
export async function knowledgeRisks(payload, context) {
  const { inputs } = unpack(payload, context);
  const map = await loadVisibleMap();
  if (!map) return NO_SCAN;
  const base = await siteUrl();

  let areas = Object.values(map.areas).filter((a) => a.riskLevel !== 'insufficient');
  if (inputs.filter) {
    const matched = new Set(matchAreas(map, inputs.filter, { limit: 50 }).map((a) => a.id));
    areas = areas.filter((a) => matched.has(a.id) || matched.has(a.parentId));
  }
  const ranked = areas.sort((a, b) => riskRank(a.riskLevel) - riskRank(b.riskLevel) || b.recentItemCount - a.recentItemCount);
  const counts = {};
  ranked.forEach((a) => (counts[a.riskLevel] = (counts[a.riskLevel] || 0) + 1));
  return {
    totals: counts,
    needsAttention: ranked
      .filter((a) => ['critical', 'high'].includes(a.riskLevel))
      .slice(0, 8)
      .map((a) => describeArea(map, base, a, { experts: 2 })),
    scannedAt: map.generatedAt,
    changesSinceLastScan: describeChanges(map),
  };
}

/** Areas whose risk moved since the previous scan (only areas the user can see). */
function describeChanges(map) {
  const changes = map.changes;
  if (!changes?.since) return { note: 'This is the first scan, so there is nothing to compare yet.' };
  const rows = Object.entries(changes.areas || {})
    .filter(([id]) => map.areas[id])
    .map(([id, c]) => ({ area: map.areas[id].name, from: c.from || 'new', to: c.to }));
  const worse = rows.filter((r) => r.from !== 'new' && riskRank(r.to) < riskRank(r.from));
  const better = rows.filter((r) => r.from !== 'new' && riskRank(r.to) > riskRank(r.from));
  return {
    previousScan: changes.since,
    riskier: worse,
    improved: better,
    newlyMapped: rows.filter((r) => r.from === 'new').map((r) => ({ area: r.area, risk: r.to })),
  };
}

/** Resolves names or explains why they couldn't be resolved. */
function resolvePeople(map, text, selfId) {
  const r = matchPeople(map.people, text, { selfId });
  if (r.ambiguous.length || r.unknown.length || !r.matched.length) {
    return {
      error: {
        message: 'Could not identify everyone. Ask the user to clarify before continuing.',
        unknown: r.unknown,
        ambiguous: r.ambiguous.map((a) => ({ name: a.name, couldBe: a.candidates.map((c) => c.name) })),
      },
    };
  }
  return { ids: r.matched.map((m) => m.id), names: r.matched.map((m) => m.name) };
}

/** GET — what stalls if these people are away? */
export async function simulateAbsenceAction(payload, context) {
  const { inputs, accountId } = unpack(payload, context);
  const map = await loadVisibleMap();
  if (!map) return NO_SCAN;
  const who = resolvePeople(map, inputs.people, accountId);
  if (who.error) return who.error;

  const sim = simulateAbsence(map, who.ids);
  const plan = buildHandoffPlan(map, who.ids);
  return {
    absent: who.names,
    summary: {
      areasWithNobodyLeft: sim.summary.uncovered,
      areasWithThinCover: sim.summary.thin,
      areasATeammateCanCover: sim.summary.covered,
    },
    impacted: sim.impacted.slice(0, 12).map((i) => ({
      area: i.name,
      coverage: i.coverage === 'uncovered' ? 'nobody left who knows it' : i.coverage === 'thin' ? 'thin cover' : 'a teammate can cover',
      knowledgeUnavailable: pct(i.lostShare),
      bestBackup: i.backup ? describePerson(map, i.backup.personId).name : null,
    })),
    handoffTasksThatWouldBeCreated: plan.tasks.length,
  };
}

/** CREATE — create knowledge-handoff work items. The agent must get explicit confirmation first. */
export async function createHandoffTasksAction(payload, context) {
  const { inputs, accountId } = unpack(payload, context);
  const map = await loadVisibleMap();
  if (!map) return NO_SCAN;
  const who = resolvePeople(map, inputs.people, accountId);
  if (who.error) return who.error;

  const projectKey = String(inputs.projectKey || '').trim().toUpperCase();
  const { tasks } = buildHandoffPlan(map, who.ids);
  if (!tasks.length) return { message: `Nothing needs a handoff — ${who.names.join(' and ')} don't hold knowledge that others lack.` };

  const result = await createHandoffIssues(tasks, map.people, projectKey);
  return {
    created: result.created.map((c) => ({ workItem: c.key, url: c.url, area: map.areas[c.areaId]?.name })),
    alreadyOpen: result.skipped.map((s) => ({ workItem: s.key, area: map.areas[s.areaId]?.name })),
    failed: result.failed.map((f) => ({ area: map.areas[f.areaId]?.name, error: f.error })),
  };
}
