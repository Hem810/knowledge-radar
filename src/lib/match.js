/**
 * Matching free text (from a person typing, or from a Rovo agent) to areas and people.
 * Pure functions, so they can be unit-tested.
 */

const words = (s = '') => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const STOP = new Set(['the', 'a', 'an', 'of', 'for', 'and', 'in', 'on', 'about', 'team', 'space', 'area', 'project', 'work']);

/**
 * Areas whose name (or parent space's name) best matches `topic`.
 * "infra" matches "Infrastructure"; "mobile platform" prefers "Mobile Platform" over "Mobile".
 */
export function matchAreas(map, topic, { limit = 5 } = {}) {
  const terms = words(topic).filter((w) => !STOP.has(w));
  if (!terms.length) return [];
  const scored = [];
  for (const area of Object.values(map.areas)) {
    if (area.riskLevel === 'insufficient') continue;
    const name = words(area.name);
    const parent = area.parentId ? words(map.areas[area.parentId]?.name || area.parentId.split(':')[1]) : [];
    let score = 0;
    for (const t of terms) {
      if (name.includes(t)) score += 3;
      else if (name.some((w) => w.startsWith(t) || (t.length > 3 && t.startsWith(w)))) score += 2;
      else if (parent.some((w) => w === t || w.startsWith(t))) score += 1;
    }
    if (score === 0) continue;
    // Prefer areas that cover all the terms, then exact-length names, then busier areas.
    const coverage = score / (terms.length * 3);
    const tightness = terms.length / Math.max(name.length, terms.length);
    scored.push({ area, score: coverage * 10 + tightness + Math.log10(area.itemCount + 1) / 10 });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.area);
}

const SELF = new Set(['me', 'i', 'myself']);

/**
 * Resolves names like "Alana", "mitch davis" or "Alana and Max" to active people.
 * "me", "I" or "myself" resolve to `selfId` (the person asking), when given.
 * Returns { matched: [{ id, name }], unknown: ['Bob'], ambiguous: [{ name, candidates }] }.
 */
export function matchPeople(people, text, { selfId = null } = {}) {
  const names = String(text || '')
    .split(/,|\band\b|&|;/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const active = Object.entries(people).filter(([, p]) => p.active !== false);
  const result = { matched: [], unknown: [], ambiguous: [] };

  for (const raw of names) {
    const q = words(raw);
    if (!q.length) continue;
    if (q.length === 1 && SELF.has(q[0])) {
      if (selfId && people[selfId]) result.matched.push({ id: selfId, name: people[selfId].name });
      else result.unknown.push(raw);
      continue;
    }
    const hits = active.filter(([, p]) => {
      const pn = words(p.name);
      return q.every((t) => pn.some((w) => w === t || w.startsWith(t)));
    });
    const exact = hits.filter(([, p]) => words(p.name).join(' ') === q.join(' '));
    const chosen = exact.length === 1 ? exact : hits;
    if (chosen.length === 1) result.matched.push({ id: chosen[0][0], name: chosen[0][1].name });
    else if (chosen.length === 0) result.unknown.push(raw);
    else result.ambiguous.push({ name: raw, candidates: chosen.map(([id, p]) => ({ id, name: p.name })) });
  }
  return result;
}
