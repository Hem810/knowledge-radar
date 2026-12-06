/**
 * Knowledge handoffs: turn "what if these people are away?" into concrete Jira tasks.
 *
 * buildHandoffPlan() is pure (tested); createHandoffIssues() talks to Jira as the current
 * user, so Jira's own "Create issues" permission decides what they can create.
 */
import api, { route } from '@forge/api';
import { simulateAbsence } from './engine.js';
import * as store from './store.js';

export const HANDOFF_LABEL = 'knowledge-handoff';
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,49}$/;
const pct = (x) => `${Math.round(x * 100)}%`;

/**
 * For every area that would lose most of its knowledge, propose a handoff from the
 * absent person who holds it to the best available backup.
 */
export function buildHandoffPlan(map, absentIds) {
  const absent = new Set(absentIds);
  const sim = simulateAbsence(map, absentIds);
  const tasks = [];

  for (const impact of sim.impacted) {
    if (impact.coverage === 'covered' && impact.lostShare < 0.5) continue;
    const area = map.areas[impact.areaId];
    const holder = area.experts.find((e) => absent.has(e.personId));
    if (!holder) continue;

    // Best backup: someone active who already knows this area; failing that, the parent space.
    let backupId = impact.backup?.personId || null;
    if (!backupId && area.parentId && map.areas[area.parentId]) {
      backupId = map.areas[area.parentId].experts.find((e) => !absent.has(e.personId) && map.people[e.personId]?.active !== false)?.personId || null;
    }

    tasks.push({
      areaId: area.id,
      areaName: area.name,
      source: area.source,
      parentName: area.parentId ? map.areas[area.parentId]?.name || null : null,
      coverage: impact.coverage,
      holderId: holder.personId,
      holderShare: holder.share,
      backupId,
      items: holder.topItems || [],
    });
  }
  return { tasks, summary: sim.summary };
}

/** The Jira work item summary for a handoff task. */
export function taskSummary(task, people) {
  const holder = people[task.holderId]?.name || 'a teammate';
  const backup = task.backupId ? people[task.backupId]?.name : null;
  const where = task.parentName ? `${task.areaName} (${task.parentName})` : task.areaName;
  return `Knowledge handoff: ${where} — ${holder} → ${backup || 'backup needed'}`.slice(0, 250);
}

/** Atlassian Document Format description explaining why the task exists and what to do. */
export function taskDescription(task, people, siteUrl) {
  const holder = people[task.holderId]?.name || 'A teammate';
  const backup = task.backupId ? people[task.backupId]?.name : null;
  const source = task.source === 'confluence' ? 'Confluence space' : 'Jira space';
  const text = (t, marks) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });
  const para = (...content) => ({ type: 'paragraph', content });
  const bullets = (lines) => ({
    type: 'bulletList',
    content: lines.map((content) => ({ type: 'listItem', content: [para(...(Array.isArray(content) ? content : [text(content)]))] })),
  });
  const link = (title, url) => {
    if (!url) return text(title);
    const href = url.startsWith('http') ? url : `${siteUrl}${url}`;
    return text(title, [{ type: 'link', attrs: { href } }]);
  };

  return {
    type: 'doc',
    version: 1,
    content: [
      para(
        text('Knowledge Radar found that '),
        text(holder, [{ type: 'strong' }]),
        text(` holds ${pct(task.holderShare)} of what the team knows about `),
        text(task.areaName, [{ type: 'strong' }]),
        text(` (${source}). `),
        text(task.coverage === 'uncovered' ? 'No one else who is active has meaningful context.' : 'Cover from the rest of the team is thin.'),
      ),
      { type: 'heading', attrs: { level: 3 }, content: [text('Suggested handoff')] },
      bullets([
        backup ? `Pair ${backup} with ${holder} on the next piece of work here.` : `Nominate a backup for ${task.areaName} and pair them with ${holder}.`,
        'Walk through the items below together — they are where most of the knowledge lives.',
        'Write down what is not written down yet (runbooks, decisions, gotchas) in Confluence.',
        'If pairing is not possible, record a short Loom walkthrough.',
      ]),
      ...(task.items.length
        ? [
            { type: 'heading', attrs: { level: 3 }, content: [text('Where the knowledge lives')] },
            bullets(task.items.map((it) => [link(it.kind === 'issue' ? `${it.id} · ${it.title}` : it.title, it.url)])),
          ]
        : []),
      para(text('Created by Knowledge Radar.', [{ type: 'em' }])),
    ],
  };
}

/** Picks the "Task" work type in a Jira space (or the first standard type). */
async function pickIssueType(projectKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  if (!res.ok) throw new Error(`You can’t create work items in ${projectKey} (${res.status}). Ask a Jira admin for the Create work items permission.`);
  const body = await res.json();
  const types = (body.issueTypes || body.values || []).filter((t) => !t.subtask);
  const task = types.find((t) => t.name.toLowerCase() === 'task') || types[0];
  if (!task) throw new Error(`No suitable work type in ${projectKey}.`);
  return task.id;
}

async function siteBaseUrl() {
  const res = await api.asUser().requestJira(route`/rest/api/3/serverInfo`);
  return res.ok ? (await res.json()).baseUrl : '';
}

/**
 * Puts each handoff in the Jira space it's about, when the user can create work items there;
 * Confluence areas and spaces they can't create in go to `fallbackKey`.
 */
export function assignProjects(tasks, creatableKeys, fallbackKey) {
  const creatable = new Set(creatableKeys);
  return tasks.map((t) => {
    const own = t.areaId.startsWith('jira:') ? t.areaId.slice(5).split('/')[0] : null;
    return { ...t, projectKey: own && creatable.has(own) ? own : fallbackKey };
  });
}

/**
 * Applies the backups a person picked in the planner. Only active people who aren't among
 * those away can be a backup; anything else keeps the suggested backup.
 */
export function applyBackups(tasks, backups = {}, people = {}, absentIds = []) {
  const absent = new Set(absentIds);
  return tasks.map((t) => {
    const pick = backups[t.areaId];
    const valid = pick && people[pick] && people[pick].active !== false && !absent.has(pick);
    return valid ? { ...t, backupId: pick } : t;
  });
}

/**
 * Creates one Jira work item per handoff task, in the task's own `projectKey` if it has one
 * (see assignProjects) or else in `projectKey`. Each is assigned to the person who holds the
 * knowledge (or the backup, if the holder has left). Skips areas that already have an open
 * handoff from this app for the same person.
 */
export async function createHandoffIssues(tasks, people, projectKey) {
  if (!tasks.length) return { created: [], skipped: [], failed: [] };
  const targets = [...new Set(tasks.map((t) => t.projectKey || projectKey))];
  if (targets.some((k) => !PROJECT_KEY.test(k || ''))) throw new Error('Choose a valid Jira space.');
  // Look up each space's work type separately, so one unusual space can't block the others.
  const [lookups, siteUrl, existing] = await Promise.all([
    Promise.allSettled(targets.map((k) => pickIssueType(k))),
    siteBaseUrl(),
    store.get(store.keys.handoffs).then((h) => h || {}),
  ]);
  const typeIds = {};
  const typeErrors = {};
  targets.forEach((k, i) => (lookups[i].status === 'fulfilled' ? (typeIds[k] = lookups[i].value) : (typeErrors[k] = lookups[i].reason?.message)));

  const created = [];
  const skipped = [];
  const failed = [];
  for (const task of tasks) {
    const prior = existing[task.areaId];
    if (prior && prior.holderId === task.holderId && (await isOpen(prior.key))) {
      skipped.push({ areaId: task.areaId, key: prior.key, reason: 'A handoff is already open.' });
      continue;
    }

    const assigneeId = people[task.holderId]?.active !== false ? task.holderId : task.backupId;
    const target = task.projectKey || projectKey;
    if (!typeIds[target]) {
      failed.push({ areaId: task.areaId, error: typeErrors[target] || `Couldn’t create work items in ${target}.` });
      continue;
    }
    const fields = {
      project: { key: target },
      issuetype: { id: typeIds[target] },
      summary: taskSummary(task, people),
      description: taskDescription(task, people, siteUrl),
      labels: [HANDOFF_LABEL],
      ...(assigneeId ? { assignee: { accountId: assigneeId } } : {}),
    };

    let res = await postIssue(fields);
    let assignAfter = false;
    if (!res.ok && fields.assignee) {
      // Some spaces leave Assignee off the create screen: create it first, then assign it.
      delete fields.assignee;
      res = await postIssue(fields);
      assignAfter = true;
    }
    if (!res.ok) {
      failed.push({ areaId: task.areaId, error: `${res.status}: ${(await res.text()).slice(0, 200)}` });
      continue;
    }
    const { key } = await res.json();
    if (assignAfter) {
      // Prefer the person who holds the knowledge; if they can't be assigned in this space,
      // give it to the backup rather than leave it to the space's default assignee.
      const tryAssign = async (id) => id && (await assignIssue(key, id).then((r) => r.ok).catch(() => false));
      if (!(await tryAssign(assigneeId)) && task.backupId !== assigneeId) await tryAssign(task.backupId);
    }
    created.push({ areaId: task.areaId, key, url: `${siteUrl}/browse/${key}` });
    existing[task.areaId] = { key, holderId: task.holderId, backupId: task.backupId, createdAt: new Date().toISOString() };
  }

  await store.set(store.keys.handoffs, existing);
  return { created, skipped, failed };
}

/** Assigns a work item through the dedicated endpoint, which doesn't depend on screens. */
function assignIssue(issueKey, accountId) {
  return api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/assignee`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ accountId }),
  });
}

function postIssue(fields) {
  return api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ fields }),
  });
}

async function isOpen(issueKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=status`);
  if (!res.ok) return false;
  const issue = await res.json();
  return issue.fields?.status?.statusCategory?.key !== 'done';
}

/** Handoffs this app created, keyed by area. */
export async function listHandoffs() {
  return (await store.get(store.keys.handoffs)) || {};
}

/**
 * Where each handoff stands now, in one request: { [key]: 'open' | 'done' }. Work items that
 * were deleted, or that the viewer can't see, are left out. Returns null if Jira can't say.
 */
export async function handoffStatuses(keys) {
  if (!keys.length) return {};
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/bulkfetch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ issueIdsOrKeys: keys.slice(0, 100), fields: ['status'] }),
  });
  if (!res.ok) return null;
  const { issues = [] } = await res.json();
  return Object.fromEntries(issues.map((i) => [i.key, i.fields?.status?.statusCategory?.key === 'done' ? 'done' : 'open']));
}

/** Jira spaces where the current user can create work items. */
export async function fetchCreatableProjects() {
  const res = await api.asUser().requestJira(route`/rest/api/3/permissions/project`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ permissions: ['CREATE_ISSUES'] }),
  });
  if (!res.ok) return [];
  const body = await res.json();
  return (body.projects || []).map((p) => ({ key: p.key, id: p.id })).filter((p) => PROJECT_KEY.test(p.key));
}
