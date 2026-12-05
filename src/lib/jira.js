/**
 * Jira collector: turns Jira work items into knowledge "items" for the engine.
 *
 * All calls run as the current user, so a scan only ever sees work that user can see.
 */
import api, { route } from '@forge/api';

const ISSUE_FIELDS = [
  'summary', 'assignee', 'reporter', 'project', 'components', 'status',
  'created', 'updated', 'resolutiondate', 'comment', 'worklog',
];

/** Accounts that represent people (not apps, automation or customers). */
export function isPerson(user) {
  if (!user || user.accountType !== 'atlassian') return false;
  const name = user.displayName || '';
  return !/(^|[-_\s])bot($|[-_\s\d])/i.test(name) && !/bitbucket|automation|integration/i.test(name);
}

/** Every person on the site, active or deactivated ("Former user"). */
export async function fetchPeople({ max = 1000 } = {}) {
  const people = {};
  for (let startAt = 0; startAt < max; startAt += 200) {
    const res = await api.asUser().requestJira(route`/rest/api/3/users/search?startAt=${startAt}&maxResults=200`);
    if (!res.ok) throw new Error(`Could not list users (${res.status})`);
    const page = await res.json();
    for (const u of page) {
      if (isPerson(u)) people[u.accountId] = { name: u.displayName, active: u.active !== false, avatarUrl: u.avatarUrls?.['48x48'] || null };
    }
    if (page.length < 200) break;
  }
  return people;
}

/** One page of work items (with comments, work logs and change history). */
export async function fetchIssuePage({ jql, nextPageToken, maxResults = 50 }) {
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ jql, maxResults, fields: ISSUE_FIELDS, expand: 'changelog', nextPageToken }),
  });
  if (!res.ok) throw new Error(`Jira search failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

/**
 * Converts a Jira work item into an engine item. Also records the areas it belongs to
 * (its space, and each component) in `areaMeta`.
 */
export function normalizeIssue(issue, areaMeta) {
  const f = issue.fields;
  const projectKey = f.project.key;
  const projectArea = `jira:${projectKey}`;
  const areas = [projectArea];
  areaMeta[projectArea] = { name: f.project.name, source: 'jira', key: projectKey };
  for (const c of f.components || []) {
    const id = `jira:${projectKey}/${c.name}`;
    areas.push(id);
    areaMeta[id] = { name: c.name, source: 'jira', key: projectKey, parentId: projectArea };
  }

  const contributions = [];
  const add = (user, kind, at) => {
    if (isPerson(user) && at) contributions.push([user.accountId, kind, at]);
  };

  const done = f.status?.statusCategory?.key === 'done';
  add(f.assignee, done ? 'resolvedAssignee' : 'openAssignee', done ? f.resolutiondate || f.updated : f.updated);
  add(f.reporter, 'reporter', f.created);
  for (const c of f.comment?.comments || []) add(c.author, 'comment', c.created);
  for (const w of f.worklog?.worklogs || []) add(w.author, 'worklog', w.started);
  for (const h of issue.changelog?.histories || []) add(h.author, 'update', h.created);

  return { id: issue.key, kind: 'issue', title: f.summary, url: `/browse/${issue.key}`, areas, contributions: keepRecent(contributions) };
}

/**
 * Keeps at most `perKind` of each person's contributions of one kind (the most recent).
 * The engine caps each item's score anyway, so this loses nothing meaningful but keeps
 * stored scan chunks small (busy work items can have hundreds of history entries).
 */
export function keepRecent(contributions, perKind = 5) {
  const groups = new Map();
  for (const c of contributions) {
    const k = `${c[0]}|${c[1]}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  return [...groups.values()].flatMap((list) => list.sort((a, b) => (a[2] < b[2] ? 1 : -1)).slice(0, perKind));
}

/** Jira spaces (projects) the current user can browse — used to filter what they are shown. */
export async function fetchVisibleProjectKeys() {
  const keys = new Set();
  for (let startAt = 0; startAt < 1000; startAt += 100) {
    const res = await api.asUser().requestJira(route`/rest/api/3/project/search?startAt=${startAt}&maxResults=100`);
    if (!res.ok) return null; // can't tell: caller falls back to showing nothing extra
    const page = await res.json();
    page.values.forEach((p) => keys.add(p.key));
    if (page.isLast) break;
  }
  return keys;
}
