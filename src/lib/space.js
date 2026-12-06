/**
 * "Who knows this space?" for a Confluence page: the people who understand the page's space,
 * plus any Jira space that is clearly the same team's work (same key or same name).
 * Pure functions, so they can be unit-tested.
 */
import { whoToAsk } from './engine.js';

const norm = (s = '') => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Jira spaces that belong with a Confluence space: same key ("HR" ↔ "HR") or same name. */
export function relatedJiraAreas(map, confArea) {
  const key = confArea.id.split(':')[1];
  const name = norm(confArea.name);
  return Object.values(map.areas).filter(
    (a) => a.source === 'jira' && !a.parentId && a.riskLevel !== 'insufficient' && (a.id === `jira:${key}` || norm(a.name) === name),
  );
}

/**
 * Ranks people for a Confluence space. The viewer is never suggested to themselves.
 * Returns null when the space isn't in the latest scan (or the viewer can't see it).
 */
export function rankForSpace(map, spaceKey, viewerId, { limit = 3, minShare = 0.05 } = {}) {
  const area = map.areas[`conf:${spaceKey}`];
  if (!area) return null;
  const related = relatedJiraAreas(map, area);
  const areaIds = [area.id, ...related.map((a) => a.id)];
  const experts = whoToAsk(map, areaIds, { exclude: [viewerId], limit: limit + 5 })
    .filter((x) => x.via.some((v) => v.share >= minShare))
    .slice(0, limit);
  const summary = (a) => ({ id: a.id, name: a.name, source: a.source, riskLevel: a.riskLevel, busFactor: a.busFactor, riskReasons: a.riskReasons, top: a.experts[0] || null });
  return { space: summary(area), related: related.map(summary), experts };
}
