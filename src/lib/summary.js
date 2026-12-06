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
export function summarizeArea(a, key) {
  return {
    id: a.id,
    ...(key ? { key } : {}),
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

/**
 * Forge storage holds at most about 240 KB per value. Big sites can produce more than that
 * (hundreds of areas, a thousand people, busy work items), so large lists are written in
 * parts. Splits `list` into consecutive parts whose JSON stays under `maxBytes`.
 */
export function splitBySize(list, maxBytes = 180_000) {
  const parts = [];
  let current = [];
  let size = 2;
  for (const entry of list) {
    const bytes = new TextEncoder().encode(JSON.stringify(entry)).length + 1;
    if (current.length && size + bytes > maxBytes) {
      parts.push(current);
      current = [];
      size = 2;
    }
    current.push(entry);
    size += bytes;
  }
  if (current.length || !parts.length) parts.push(current);
  return parts;
}

/**
 * Rebuilds the snapshot index from its stored parts: area summaries and people are kept
 * under their own keys (see finalizeScan). Snapshots saved before parts existed already
 * hold `areas` and `people` inline and are returned unchanged.
 */
export function assembleIndex(index, summaryRows = [], peopleRows = []) {
  if (!index || !index.summaryParts) return index;
  // Only the parts this index lists: a bigger earlier scan may have left extra ones behind.
  const byPart = (rows, count) =>
    rows
      .filter((r) => partNumber(r.key) < count)
      .sort((a, b) => partNumber(a.key) - partNumber(b.key))
      .flatMap((r) => r.value);
  const areas = byPart(summaryRows, index.summaryParts);
  const people = Object.fromEntries(byPart(peopleRows, index.peopleParts || 0));
  const areaKeys = Object.fromEntries(areas.map((a) => [a.id, a.key]));
  return { ...index, areas, people, areaKeys };
}

const partNumber = (key) => Number(String(key).split(':').pop());

/**
 * How risk moved since the previous scan: { [areaId]: { from, to } } for areas whose risk
 * level changed, with from = null for areas that are new. Unchanged areas are left out, and
 * so are areas with too little data to judge. If most areas are new (a first scan, or a scan
 * that saw far more spaces), there's nothing meaningful to compare, so it returns {}.
 */
export function diffRisk(previousAreas, currentAreas, { maxEntries = 500 } = {}) {
  if (!previousAreas?.length) return {};
  const before = new Map(previousAreas.map((a) => [a.id, a.riskLevel]));
  const judged = currentAreas.filter((a) => a.riskLevel !== 'insufficient');
  const out = {};
  let fresh = 0;
  for (const a of judged) {
    const from = before.get(a.id);
    if (from === undefined || from === 'insufficient') {
      out[a.id] = { from: null, to: a.riskLevel };
      fresh += 1;
    } else if (from !== a.riskLevel) {
      out[a.id] = { from, to: a.riskLevel };
    }
  }
  if (judged.length && fresh / judged.length > 0.5) return {};
  return Object.fromEntries(Object.entries(out).slice(0, maxEntries));
}
