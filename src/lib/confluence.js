/**
 * Confluence helpers. Runs as the current user.
 */
import api, { route } from '@forge/api';

/** Keys of the Confluence spaces the current user can see. */
export async function fetchVisibleSpaceKeys() {
  const keys = new Set();
  let cursor = null;
  for (let i = 0; i < 20; i++) {
    const res = cursor
      ? await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=250&cursor=${cursor}`)
      : await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=250`);
    if (!res.ok) throw new Error(`Could not list Confluence spaces (${res.status})`);
    const page = await res.json();
    page.results.forEach((s) => keys.add(s.key));
    const next = page._links?.next;
    if (!next) break;
    cursor = new URL(next, 'https://x').searchParams.get('cursor');
  }
  return keys;
}
