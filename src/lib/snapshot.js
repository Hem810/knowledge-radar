/**
 * Reading the latest scan results, filtered to what the current user may see.
 * Shared by the UI resolvers and the Rovo agent's actions.
 */
import * as store from './store.js';
import { fetchVisibleProjectKeys } from './jira.js';
import { fetchVisibleSpaceKeys } from './confluence.js';
import { assembleIndex } from './summary.js';

/** The latest scan's index, with its area summaries and people put back together. */
export async function loadIndex() {
  const index = await store.get(store.keys.index);
  if (!index?.summaryParts) return index || null;
  const [summaries, people] = await Promise.all([
    store.getAllByPrefix(store.keys.summaryPrefix),
    store.getAllByPrefix(store.keys.peoplePrefix),
  ]);
  return assembleIndex(index, summaries, people);
}

/**
 * Returns a predicate saying whether the current user may see an area.
 * Jira areas need browse access to the space; Confluence areas need access to the space.
 * If a permission lookup fails we hide that source rather than risk leaking it.
 */
export async function visibilityFilter() {
  const [projects, spaces] = await Promise.all([
    fetchVisibleProjectKeys().catch(() => null),
    fetchVisibleSpaceKeys().catch(() => null),
  ]);
  return (area) => {
    if (!area) return false;
    const key = area.id.split(':')[1].split('/')[0];
    if (area.source === 'jira') return !!projects?.has(key);
    if (area.source === 'confluence') return !!spaces?.has(key);
    return false;
  };
}

/**
 * Every area's full detail that the current user may see, plus people.
 * Returns null when no scan has been run yet.
 */
export async function loadVisibleMap() {
  const index = await loadIndex();
  if (!index) return null;
  const [rows, canSee] = await Promise.all([store.getAllByPrefix('snapshot:area:'), visibilityFilter()]);
  const areas = {};
  for (const { value } of rows) if (canSee(value)) areas[value.id] = value;
  return { areas, people: index.people, generatedAt: index.generatedAt, changes: index.changes || null };
}
