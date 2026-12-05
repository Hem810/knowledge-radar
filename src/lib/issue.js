/**
 * "Who knows this best?" for a single Jira work item.
 */
import api, { route } from '@forge/api';
import { whoToAsk } from './engine.js';
import { isPerson } from './jira.js';

/** The bits of a work item we need: its space, components and the people already on it. */
export async function fetchIssueForRanking(issueKey) {
  const res = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,project,components,assignee,reporter,comment`,
  );
  if (!res.ok) throw new Error(`Could not read ${issueKey} (${res.status})`);
  const issue = await res.json();
  return normalizeForRanking(issue);
}

export function normalizeForRanking(issue) {
  const f = issue.fields;
  const participants = new Map();
  const add = (user, role) => {
    if (!isPerson(user)) return;
    const p = participants.get(user.accountId) || { personId: user.accountId, roles: [] };
    if (!p.roles.includes(role)) p.roles.push(role);
    participants.set(user.accountId, p);
  };
  add(f.assignee, 'assignee');
  add(f.reporter, 'reporter');
  for (const c of f.comment?.comments || []) add(c.author, 'commented');
  return {
    key: issue.key,
    summary: f.summary,
    projectKey: f.project.key,
    components: (f.components || []).map((c) => c.name),
    participants: [...participants.values()],
  };
}

/**
 * Ranks people for a work item: experts in its components first, then its space.
 * People already on the work item are listed separately (you'd ask them anyway),
 * and the viewer is never suggested to themselves.
 */
export function rankForIssue(map, issue, viewerId, { limit = 3, minShare = 0.05 } = {}) {
  const areaIds = [
    ...issue.components.map((c) => `jira:${issue.projectKey}/${c}`),
    `jira:${issue.projectKey}`,
  ].filter((id) => map.areas[id]);

  // Only suggest people with real hands-on experience (at least 5% of an area's knowledge).
  const onItem = new Set(issue.participants.map((p) => p.personId));
  const experts = whoToAsk(map, areaIds, { exclude: [viewerId, ...onItem], limit: limit + 5 })
    .filter((x) => x.via.some((v) => v.share >= minShare))
    .slice(0, limit);

  const areas = areaIds.map((id) => {
    const a = map.areas[id];
    return { id, name: a.name, riskLevel: a.riskLevel, busFactor: a.busFactor, riskReasons: a.riskReasons, top: a.experts[0] || null };
  });

  // How much each person already on the work item knows about its area.
  const shareIn = (personId) => {
    for (const id of areaIds) {
      const e = map.areas[id].experts.find((x) => x.personId === personId);
      if (e) return { areaId: id, share: e.share };
    }
    return null;
  };
  const onThisItem = issue.participants
    .filter((p) => p.personId !== viewerId)
    .map((p) => ({ ...p, knows: shareIn(p.personId) }));

  return { issueKey: issue.key, areas, experts, onThisItem };
}
