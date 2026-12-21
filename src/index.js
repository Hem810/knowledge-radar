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
import { buildKnowledgeMap, simulateAbsence } from './lib/engine.js';
import { mergeDuplicates, byRisk, summarizeArea, countRisk, summarizeStats, compactPeople, splitBySize, diffRisk } from './lib/summary.js';
import { fetchPeople, fetchIssuePage, normalizeIssue, fetchVisibleProjectKeys } from './lib/jira.js';
import { fetchContentCreatedBy, fetchTeams } from './lib/twg.js';
import { loadIndex, loadVisibleMap, visibilityFilter } from './lib/snapshot.js';
import { fetchIssueForRanking, rankForIssue } from './lib/issue.js';
import { rankForSpace } from './lib/space.js';
import { buildHandoffPlan, createHandoffIssues, fetchCreatableProjects, listHandoffs, handoffStatuses, assignProjects, applyBackups } from './lib/handoff.js';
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
  // Busy work items carry many contributions, so a page may need more than one key.
  const parts = splitBySize(items);
  await store.setEach(parts.map((part, i) => [`${store.keys.scanJira(scanId, n)}:${i}`, { items: part, areaMeta }]));
  return { count: items.length, nextPageToken: page.nextPageToken || null };
});

resolver.define('scanPerson', async ({ payload }) => {
  const { scanId, n, accountId } = payload;
  const areaMeta = {};
  const [items, teams] = await Promise.all([
    fetchContentCreatedBy(accountId, areaMeta).catch((e) => {
      // Rate limits and outages are temporary: fail this call so the scan retries the person later.
      if (e.code === 'RATE_LIMITED' || e.code === 'UNAVAILABLE') throw e;
      console.warn(`Content lookup failed for ${accountId}: ${e.message}`);
      return [];
    }),
    fetchTeams(accountId).catch(() => []),
  ]);
  if (items.length || teams.length) {
    const parts = splitBySize(items);
    await store.setEach(parts.map((part, i) => [`${store.keys.scanConf(scanId, n)}:${i}`, { accountId, items: part, areaMeta, teams: i === 0 ? teams : [] }]));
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

  // Save: one key per area (full detail), area summaries and people in size-limited parts,
  // and a small index that says how many parts there are.
  const areaList = Object.values(map.areas).sort(byRisk);
  const previous = await loadIndex(); // put back together, so its areas can be compared
  const summaryParts = splitBySize(areaList.map((area, i) => summarizeArea(area, store.keys.area(i))));
  const peopleParts = splitBySize(Object.entries(compactPeople(map.people)));
  await store.setMany(areaList.map((area, i) => [store.keys.area(i), area]));
  await store.setEach([
    ...summaryParts.map((part, i) => [store.keys.summary(i), part]),
    ...peopleParts.map((part, i) => [store.keys.people(i), part]),
  ]);

  const index = {
    scanId,
    generatedAt: map.generatedAt,
    scannedBy: context.accountId,
    stats: summarizeStats(areaList, items, people),
    areaCount: areaList.length,
    summaryParts: summaryParts.length,
    peopleParts: peopleParts.length,
    // What moved since the previous scan, for "what changed?" in the UI and the Rovo agent.
    changes: { since: previous?.generatedAt || null, areas: diffRisk(previous?.areas, areaList) },
  };
  await store.set(store.keys.index, index);

  // Clean up: keys a bigger previous scan left behind, and this scan's raw chunks.
  const stale = [];
  for (let i = areaList.length; i < (previous?.areaCount || 0); i++) stale.push(store.keys.area(i));
  for (let i = summaryParts.length; i < (previous?.summaryParts || 0); i++) stale.push(store.keys.summary(i));
  for (let i = peopleParts.length; i < (previous?.peopleParts || 0); i++) stale.push(store.keys.people(i));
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
  const areas = index.areas.filter((a) => canSee(a)).map(({ key, ...area }) => area);
  const visibleIds = new Set(areas.map((a) => a.id));
  const ours = Object.entries(handoffs).filter(([id]) => visibleIds.has(id));
  // Show each handoff as in progress or done; drop work items that no longer exist.
  const statuses = await handoffStatuses(ours.map(([, h]) => h.key)).catch(() => null);
  const visibleHandoffs = Object.fromEntries(
    ours
      .map(([id, h]) => [id, { key: h.key, status: statuses ? statuses[h.key] : 'open' }])
      .filter(([, h]) => h.status),
  );
  const changes = index.changes?.since
    ? { since: index.changes.since, areas: Object.fromEntries(Object.entries(index.changes.areas || {}).filter(([id]) => visibleIds.has(id))) }
    : null;
  return {
    snapshot: { ...index, areas, stats: { ...index.stats, ...countRisk(areas) }, areaKeys: undefined, handoffs: visibleHandoffs, changes },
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
  const parentName = area.parentId ? index.areas.find((a) => a.id === area.parentId)?.name || null : null;
  return { area: { ...area, parentName }, people };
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

/** "Who knows this space?" for the Confluence page being viewed. */
resolver.define('whoKnowsSpace', async ({ payload, context }) => {
  const spaceKey = payload.spaceKey || context.extension?.space?.key;
  const map = await loadVisibleMap();
  if (!map) return { scanned: false, ranking: null };
  const ranking = spaceKey ? rankForSpace(map, spaceKey, context.accountId) : null;
  if (!ranking) return { scanned: true, ranking: null };
  const ids = [...ranking.experts.map((e) => e.personId), ranking.space.top?.personId, ...ranking.related.map((r) => r.top?.personId)];
  const people = Object.fromEntries([...new Set(ids)].filter((id) => id && map.people[id]).map((id) => [id, map.people[id]]));
  return { scanned: true, ranking, people };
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
  const personIds = payload.personIds || [];
  let tasks = buildHandoffPlan(map, personIds).tasks.filter((t) => wanted.has(t.areaId));
  tasks = applyBackups(tasks, payload.backups, map.people, personIds);
  if (payload.perSpace) {
    const creatable = (await fetchCreatableProjects()).map((p) => p.key);
    tasks = assignProjects(tasks, creatable, payload.projectKey);
  }
  const result = await createHandoffIssues(tasks, map.people, payload.projectKey);
  return { result };
});

export const handler = resolver.getDefinitions();

// Rovo agent actions live in their own file; re-exported so the manifest can reach them.
export { findExperts, knowledgeRisks, simulateAbsenceAction, createHandoffTasksAction } from './rovo.js';
