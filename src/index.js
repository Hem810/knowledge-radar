/**
 * Backend for Knowledge Radar.
 *
 * A scan runs in small steps driven by the UI (so each call stays well inside Forge's
 * time limits and the user sees progress):
 *   startScan  ->  scanJiraChunk × (pages per Jira space)  ->  scanPerson × people  ->  finalizeScan
 * Each Jira space gets its own budget of recent work items, so one very busy service desk
 * can't crowd the quieter spaces out of the picture.
 * Results are stored as a snapshot that every view reads from.
 *
 * Read resolvers always return an object ({ snapshot }, { area } …): a bare `null`
 * return reaches the UI as an empty object, which is easy to mistake for real data.
 */
import Resolver from '@forge/resolver';
import { buildKnowledgeMap, simulateAbsence, riskRank } from './lib/engine.js';
import { fetchPeople, fetchIssuePage, normalizeIssue, fetchVisibleProjectKeys } from './lib/jira.js';
import { fetchContentCreatedBy, fetchTeams } from './lib/twg.js';
import { loadIndex, loadVisibleMap, visibilityFilter } from './lib/snapshot.js';
import { fetchIssueForRanking, rankForIssue } from './lib/issue.js';
import { buildHandoffPlan, createHandoffIssues, fetchCreatableProjects, listHandoffs } from './lib/handoff.js';
import * as store from './lib/store.js';

const SCAN = {
  lookbackDays: 730, // last two years of work
  pageSize: 100,
  perProject: 500, // most recent work items read per Jira space
};

// Jira space keys are uppercase letters, digits and underscores. Validating keeps JQL safe.
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,49}$/;

const resolver = new Resolver();

// ---------------------------------------------------------------------------------------
// Scanning
// ---------------------------------------------------------------------------------------

resolver.define('startScan', async () => {
  // Remove leftovers from scans that never finished (closed tab, network failure…).
  const abandoned = await store.getAllByPrefix('scan:');
  await store.deleteMany(abandoned.map((e) => e.key));

  const scanId = Date.now().toString(36);
  const [people, projects] = await Promise.all([fetchPeople(), fetchVisibleProjectKeys()]);
  await store.set(store.keys.scanPeople(scanId), people);
  return {
    scanId,
    personIds: Object.keys(people),
    projectKeys: [...(projects || [])].filter((k) => PROJECT_KEY.test(k)).sort(),
    perProject: SCAN.perProject,
  };
});

resolver.define('scanJiraChunk', async ({ payload }) => {
  const { scanId, n, projectKey, nextPageToken } = payload;
  if (!PROJECT_KEY.test(projectKey || '')) throw new Error('Invalid Jira space key');
  const jql = `project = "${projectKey}" AND updated >= -${SCAN.lookbackDays}d ORDER BY updated DESC`;
  const page = await fetchIssuePage({ jql, nextPageToken, maxResults: SCAN.pageSize });
  const areaMeta = {};
  const items = (page.issues || []).map((issue) => normalizeIssue(issue, areaMeta));
  await store.set(store.keys.scanJira(scanId, n), { items, areaMeta });
  return { count: items.length, nextPageToken: page.nextPageToken || null };
});

resolver.define('scanPerson', async ({ payload }) => {
  const { scanId, n, accountId } = payload;
  const areaMeta = {};
  const [items, teams] = await Promise.all([
    fetchContentCreatedBy(accountId, areaMeta).catch((e) => {
      console.warn(`Content lookup failed for ${accountId}: ${e.message}`);
      return [];
    }),
    fetchTeams(accountId).catch(() => []),
  ]);
  if (items.length || teams.length) {
    await store.set(store.keys.scanConf(scanId, n), { accountId, items, areaMeta, teams });
  }
  return { count: items.length, teams: teams.length };
});

resolver.define('finalizeScan', async ({ payload, context }) => {
  const { scanId } = payload;
  const chunks = await store.getAllByPrefix(store.keys.scanPrefix(scanId));

  let people = {};
  const items = [];
  const areaMeta = {};
  const teamsByPerson = {};
  for (const { key, value } of chunks) {
    if (key === store.keys.scanPeople(scanId)) {
      people = value;
      continue;
    }
    items.push(...value.items);
    Object.assign(areaMeta, value.areaMeta);
    if (value.teams?.length) teamsByPerson[value.accountId] = value.teams.map((t) => t.name);
  }

  const map = buildKnowledgeMap(mergeDuplicates(items), people, areaMeta);
  for (const [id, teams] of Object.entries(teamsByPerson)) {
    if (map.people[id]) map.people[id].teams = teams;
  }

  // Save: one key per area (full detail) + an index with summaries.
  const areaList = Object.values(map.areas).sort(byRisk);
  const previous = await store.get(store.keys.index);
  const areaKeys = {};
  const writes = areaList.map((area, i) => {
    areaKeys[area.id] = store.keys.area(i);
    return [store.keys.area(i), area];
  });
  await store.setMany(writes);

  const index = {
    scanId,
    generatedAt: map.generatedAt,
    scannedBy: context.accountId,
    stats: summarizeStats(areaList, items, people),
    areas: areaList.map(summarizeArea),
    people: map.people,
    areaKeys,
    areaCount: areaList.length,
  };
  await store.set(store.keys.index, index);

  // Clean up: stale area keys from a bigger previous scan, and this scan's raw chunks.
  const stale = [];
  for (let i = areaList.length; i < (previous?.areaCount || 0); i++) stale.push(store.keys.area(i));
  await store.deleteMany([...stale, ...chunks.map((c) => c.key)]);

  return index.stats;
});

// ---------------------------------------------------------------------------------------
// Reading results (always filtered to what the viewer is allowed to see)
// ---------------------------------------------------------------------------------------

resolver.define('getSnapshot', async () => {
  const index = await loadIndex();
  if (!index) return { snapshot: null };
  const [canSee, handoffs] = await Promise.all([visibilityFilter(), listHandoffs()]);
  const areas = index.areas.filter((a) => canSee(a));
  const visibleHandoffs = Object.fromEntries(Object.entries(handoffs).filter(([id]) => areas.some((a) => a.id === id)));
  return {
    snapshot: { ...index, areas, stats: { ...index.stats, ...countRisk(areas) }, areaKeys: undefined, handoffs: visibleHandoffs },
  };
});

resolver.define('getArea', async ({ payload }) => {
  const index = await loadIndex();
  const key = index?.areaKeys?.[payload.areaId];
  if (!key) return { area: null };
  const [area, canSee] = await Promise.all([store.get(key), visibilityFilter()]);
  if (!area || !canSee(area)) return { area: null };
  // Include just the people this area mentions, so the detail view needs no other call.
  const people = Object.fromEntries(area.experts.map((e) => [e.personId, index.people[e.personId]]).filter(([, p]) => p));
  return { area, people };
});

resolver.define('simulateAbsence', async ({ payload }) => {
  const map = await loadVisibleMap();
  if (!map) return { result: null };
  return { result: simulateAbsence(map, payload.personIds || []) };
});

/** "Who knows this best?" for the work item open in the issue view. */
resolver.define('whoKnowsIssue', async ({ payload, context }) => {
  const issueKey = payload.issueKey || context.extension?.issue?.key;
  const [map, issue] = await Promise.all([loadVisibleMap(), fetchIssueForRanking(issueKey)]);
  if (!map) return { ranking: null };
  const ranking = rankForIssue(map, issue, context.accountId);
  const ids = new Set([...ranking.experts.map((e) => e.personId), ...ranking.onThisItem.map((p) => p.personId), ...ranking.areas.map((a) => a.top?.personId)]);
  const people = Object.fromEntries([...ids].filter((id) => map.people[id]).map((id) => [id, map.people[id]]));
  return { ranking, people };
});

// ---------------------------------------------------------------------------------------
// Handoffs
// ---------------------------------------------------------------------------------------

resolver.define('getHandoffPlan', async ({ payload }) => {
  const map = await loadVisibleMap();
  if (!map) return { plan: null };
  const [plan, projects] = await Promise.all([buildHandoffPlan(map, payload.personIds || []), fetchCreatableProjects()]);
  const projectNames = Object.fromEntries(Object.values(map.areas).filter((a) => a.source === 'jira' && !a.parentId).map((a) => [a.id.split(':')[1], a.name]));
  return { plan, projects: projects.map((p) => ({ ...p, name: projectNames[p.key] || p.key })) };
});

resolver.define('createHandoffTasks', async ({ payload }) => {
  const map = await loadVisibleMap();
  if (!map) return { result: null };
  const wanted = new Set(payload.areaIds || []);
  const { tasks } = buildHandoffPlan(map, payload.personIds || []);
  const result = await createHandoffIssues(tasks.filter((t) => wanted.has(t.areaId)), map.people, payload.projectKey);
  return { result };
});

export const handler = resolver.getDefinitions();

// Rovo agent actions live in their own file; re-exported so the manifest can reach them.
export { findExperts, knowledgeRisks, simulateAbsenceAction, createHandoffTasksAction } from './rovo.js';

// ---------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------

/** The same page can be found via more than one person; merge their contributions. */
function mergeDuplicates(items) {
  const byId = new Map();
  for (const item of items) {
    const existing = byId.get(item.id);
    if (!existing) byId.set(item.id, { ...item, contributions: [...item.contributions] });
    else existing.contributions.push(...item.contributions);
  }
  return [...byId.values()];
}

function byRisk(a, b) {
  return riskRank(a.riskLevel) - riskRank(b.riskLevel) || b.itemCount - a.itemCount;
}

function summarizeArea(a) {
  return {
    id: a.id,
    name: a.name,
    source: a.source,
    parentId: a.parentId,
    itemCount: a.itemCount,
    recentItemCount: a.recentItemCount,
    lastActivity: a.lastActivity,
    contributorCount: a.contributorCount,
    knowledgeableCount: a.knowledgeableCount,
    busFactor: a.busFactor,
    riskLevel: a.riskLevel,
    riskReasons: a.riskReasons,
    top: a.experts.slice(0, 3).map(({ personId, share }) => ({ personId, share })),
  };
}

function countRisk(areas) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, insufficient: 0 };
  areas.forEach((a) => (counts[a.riskLevel] = (counts[a.riskLevel] || 0) + 1));
  return counts;
}

function summarizeStats(areas, items, people) {
  return {
    ...countRisk(areas),
    areas: areas.length,
    workItems: items.filter((i) => i.kind === 'issue').length,
    pages: items.filter((i) => i.kind === 'page').length,
    people: Object.values(people).filter((p) => p.active !== false).length,
    departedPeople: Object.values(people).filter((p) => p.active === false).length,
  };
}
