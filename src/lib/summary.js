/**
 * Turning a knowledge map into the compact snapshot the UI reads.
 * Pure functions, shared by the resolver and the local preview.
 */
import { riskRank } from './engine.js';

/** The same page can be found via more than one person; merge their contributions. */
export function mergeDuplicates(items) {
  const byId = new Map();
  for (const item of items) {
    const existing = byId.get(item.id);
    if (!existing) byId.set(item.id, { ...item, contributions: [...item.contributions] });
    else existing.contributions.push(...item.contributions);
  }
  return [...byId.values()];
}

/** Riskiest first; within a level, the busiest area first. */
export function byRisk(a, b) {
  return riskRank(a.riskLevel) - riskRank(b.riskLevel) || b.itemCount - a.itemCount;
}

/** The list-view version of an area: no evidence, just the top three people. */
export function summarizeArea(a) {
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

export function countRisk(areas) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, insufficient: 0 };
  areas.forEach((a) => (counts[a.riskLevel] = (counts[a.riskLevel] || 0) + 1));
  return counts;
}

export function summarizeStats(areas, items, people) {
  return {
    ...countRisk(areas),
    areas: areas.length,
    workItems: items.filter((i) => i.kind === 'issue').length,
    pages: items.filter((i) => i.kind === 'page').length,
    people: Object.values(people).filter((p) => p.active !== false).length,
    departedPeople: Object.values(people).filter((p) => p.active === false).length,
  };
}

/**
 * Profile photos are only shown for people who appear in results, so drop the URL for
 * everyone else. Keeps the stored snapshot small on sites with many users.
 */
export function compactPeople(people) {
  const out = {};
  for (const [id, p] of Object.entries(people)) {
    const shown = p.knowsAreas > 0 || p.topExpertIn?.length > 0;
    out[id] = shown ? p : { ...p, avatarUrl: null };
  }
  return out;
}
