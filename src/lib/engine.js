/**
 * Knowledge scoring engine.
 *
 * Pure functions only (no Forge APIs), so the logic can be unit-tested locally.
 *
 * Input is a source-agnostic list of "items" (Jira issues, Confluence pages, ...):
 *   {
 *     id: 'PLAT-12',                    // unique per source
 *     kind: 'issue' | 'page',
 *     title: 'Fix login timeout',
 *     url: '/browse/PLAT-12',           // relative to the site, or absolute
 *     areas: ['jira:PLAT', 'jira:PLAT/Web'],
 *     contributions: [[accountId, contributionKind, isoDate], ...],
 *   }
 *
 * "Areas" are the units we measure knowledge for: a Jira space (project), a component
 * inside it, or a Confluence space. Each person's knowledge of an area is the sum of
 * their weighted, recency-decayed contributions to the items in that area.
 */

/** How much each kind of contribution says about someone's understanding of the work. */
export const WEIGHTS = {
  resolvedAssignee: 5, // did the work and finished it
  openAssignee: 3, // is doing the work
  worklog: 2, // logged time on it
  comment: 1.5, // discussed it
  reporter: 1, // raised it
  update: 0.5, // edited fields / moved it through the workflow
  pageCreated: 4, // wrote the document
  pageLastEditor: 2, // most recently edited the document
  pageOwner: 1, // owns the document
};

/** Human-readable labels for evidence lines. Singular/plural. */
export const KIND_LABELS = {
  resolvedAssignee: ['resolved work item', 'resolved work items'],
  openAssignee: ['open work item assigned', 'open work items assigned'],
  worklog: ['work log', 'work logs'],
  comment: ['comment', 'comments'],
  reporter: ['work item reported', 'work items reported'],
  update: ['update', 'updates'],
  pageCreated: ['page written', 'pages written'],
  pageLastEditor: ['page last edited', 'pages last edited'],
  pageOwner: ['page owned', 'pages owned'],
};

export const DEFAULTS = {
  halfLifeDays: 365, // knowledge fades: a contribution counts half as much after a year
  recencyFloor: 0.2, // ...but never drops below 20%: old knowledge is still knowledge
  perItemCap: 8, // one very noisy item (e.g. 40 comments) can't dominate an area
  minItemsPerArea: 3, // below this, we don't have enough evidence to judge an area
  activeItemsThreshold: 3, // items touched in the last 6 months for an area to count as active
  dormantAfterDays: 365, // no activity for this long: real but not urgent
  expertsPerArea: 8, // how many people we keep per area
  topItemsPerExpert: 3, // evidence items shown per person
  knowledgeableShare: 0.1, // someone with >= 10% of an area's knowledge "knows" it
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Exponential decay by age, with a floor. Returns a multiplier in [floor, 1]. */
export function recency(isoDate, now, { halfLifeDays, recencyFloor } = DEFAULTS) {
  const t = Date.parse(isoDate);
  if (Number.isNaN(t)) return recencyFloor;
  const ageDays = Math.max(0, (now - t) / DAY_MS);
  return Math.max(recencyFloor, Math.pow(0.5, ageDays / halfLifeDays));
}

/**
 * Bus factor: the smallest number of people who together hold at least half of an
 * area's knowledge. 1 means a single person is the majority of what the team knows.
 */
export function busFactor(shares) {
  const sorted = [...shares].sort((a, b) => b - a);
  let cumulative = 0;
  for (let i = 0; i < sorted.length; i++) {
    cumulative += sorted[i];
    if (cumulative >= 0.5 - 1e-9) return i + 1;
  }
  return sorted.length;
}

const pct = (x) => `${Math.round(x * 100)}%`;

/**
 * Classifies an area's risk and explains why, in plain language.
 * Rules are deliberately simple so a manager can trust (and argue with) them.
 */
export function assessRisk(area, people, options = DEFAULTS) {
  if (area.itemCount < options.minItemsPerArea || area.experts.length === 0) {
    return { level: 'insufficient', reasons: ['Not enough activity to judge this area yet.'] };
  }
  const [top, second] = area.experts;
  const topPerson = people[top.personId] || {};
  const reasons = [];
  let level;

  const departedShare = area.experts
    .filter((e) => people[e.personId] && people[e.personId].active === false)
    .reduce((sum, e) => sum + e.share, 0);

  // An area with recent work is where a missing expert hurts first; a dormant one can wait.
  const active = area.recentItemCount >= options.activeItemsThreshold;
  const now = options.now ?? Date.now();
  const dormant = !area.lastActivity || now - Date.parse(area.lastActivity) > options.dormantAfterDays * DAY_MS;

  if (topPerson.active === false && top.share >= 0.3) {
    level = 'critical';
    reasons.push(`The main expert has left — ${pct(top.share)} of this area’s knowledge walked out with them.`);
  } else if (area.busFactor === 1 && top.share >= 0.75 && active) {
    level = 'critical';
    reasons.push(`${topPerson.name || 'One person'} holds ${pct(top.share)} of the knowledge, and work here is ongoing.`);
  } else if (area.busFactor === 1 && dormant) {
    level = 'medium';
    reasons.push(`${topPerson.name || 'One person'} holds ${pct(top.share)} of the knowledge.`);
    reasons.push('It has been dormant for over a year, so it isn’t urgent — but if it’s ever needed again, they’re the one who knows.');
  } else if (area.busFactor === 1) {
    level = 'high';
    reasons.push(`${topPerson.name || 'One person'} holds ${pct(top.share)} of the knowledge.`);
    if (!active) reasons.push('It has been quiet lately — but if something breaks here, they’re the one who knows.');
  } else if (area.busFactor === 2) {
    level = 'medium';
    reasons.push('Two people hold most of the knowledge.');
  } else {
    level = 'low';
    reasons.push(`Knowledge is spread across ${area.busFactor}+ people.`);
  }

  const activeBackups = area.experts.slice(1).filter((e) => people[e.personId]?.active !== false);
  if (level !== 'low' && (!second || (activeBackups[0]?.share ?? 0) < options.knowledgeableShare)) {
    reasons.push('No one else has meaningful context.');
  }
  if (departedShare >= 0.15 && !(topPerson.active === false)) {
    reasons.push(`${pct(departedShare)} of the knowledge belongs to people who have left.`);
  }
  return { level, reasons };
}

const RISK_ORDER = { critical: 0, high: 1, medium: 2, low: 3, insufficient: 4 };
export const riskRank = (level) => RISK_ORDER[level] ?? 5;

/**
 * Builds the knowledge map: per-area experts, shares, bus factor and risk.
 *
 * @param items      normalized items (see top of file)
 * @param people     { [accountId]: { name, active, avatarUrl? } }
 * @param areaMeta   { [areaId]: { name, source: 'jira'|'confluence', parentId? } }
 */
export function buildKnowledgeMap(items, people, areaMeta, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const now = opts.now ?? Date.now();

  // areaId -> { itemIds:Set, recentItems, people: Map<personId, {score, counts, lastActive, items:[]}> }
  const acc = new Map();
  const areaAcc = (id) => {
    if (!acc.has(id)) acc.set(id, { itemIds: new Set(), recentItems: 0, lastActivity: null, people: new Map() });
    return acc.get(id);
  };

  for (const item of items) {
    // 1. Score each person's contribution to this item (decayed, capped).
    const perPerson = new Map(); // personId -> { score, counts, lastActive }
    let itemLast = null;
    for (const [who, kind, at] of item.contributions || []) {
      if (!who || !people[who] || !(kind in WEIGHTS)) continue; // skip bots / unknown kinds
      const w = WEIGHTS[kind] * recency(at, now, opts);
      const p = perPerson.get(who) || { score: 0, counts: {}, lastActive: null };
      p.score += w;
      p.counts[kind] = (p.counts[kind] || 0) + 1;
      if (at && (!p.lastActive || at > p.lastActive)) p.lastActive = at;
      if (at && (!itemLast || at > itemLast)) itemLast = at;
      perPerson.set(who, p);
    }
    const isRecent = itemLast && now - Date.parse(itemLast) <= 180 * DAY_MS;

    // 2. Add it to every area the item belongs to.
    for (const areaId of item.areas || []) {
      const a = areaAcc(areaId);
      a.itemIds.add(item.id);
      if (isRecent) a.recentItems += 1;
      if (itemLast && (!a.lastActivity || itemLast > a.lastActivity)) a.lastActivity = itemLast;
      for (const [who, p] of perPerson) {
        const score = Math.min(p.score, opts.perItemCap);
        const ap = a.people.get(who) || { score: 0, counts: {}, lastActive: null, items: [] };
        ap.score += score;
        for (const [k, n] of Object.entries(p.counts)) ap.counts[k] = (ap.counts[k] || 0) + n;
        if (p.lastActive && (!ap.lastActive || p.lastActive > ap.lastActive)) ap.lastActive = p.lastActive;
        ap.items.push({ id: item.id, title: item.title, url: item.url, kind: item.kind, weight: score });
        a.people.set(who, ap);
      }
    }
  }

  // 3. Turn accumulators into ranked, explainable area results.
  const areas = {};
  for (const [areaId, a] of acc) {
    const total = [...a.people.values()].reduce((s, p) => s + p.score, 0);
    const ranked = [...a.people.entries()]
      .map(([personId, p]) => ({ personId, ...p, share: total > 0 ? p.score / total : 0 }))
      .sort((x, y) => y.score - x.score);

    const experts = ranked.slice(0, opts.expertsPerArea).map((p) => ({
      personId: p.personId,
      score: round(p.score),
      share: round(p.share, 4),
      counts: p.counts,
      lastActive: p.lastActive,
      itemsTouched: p.items.length,
      topItems: p.items
        .sort((x, y) => y.weight - x.weight)
        .slice(0, opts.topItemsPerExpert)
        .map(({ id, title, url, kind }) => ({ id, title, url, kind })),
    }));

    const meta = areaMeta[areaId] || {};
    const area = {
      id: areaId,
      name: meta.name || areaId,
      source: meta.source || areaId.split(':')[0],
      parentId: meta.parentId || null,
      itemCount: a.itemIds.size,
      recentItemCount: a.recentItems,
      lastActivity: a.lastActivity,
      contributorCount: ranked.length,
      knowledgeableCount: ranked.filter((p) => p.share >= opts.knowledgeableShare).length,
      busFactor: busFactor(ranked.map((p) => p.share)),
      experts,
    };
    const risk = assessRisk(area, people, opts);
    area.riskLevel = risk.level;
    area.riskReasons = risk.reasons;
    areas[areaId] = area;
  }

  return { generatedAt: new Date(now).toISOString(), areas, people: summarizePeople(areas, people) };
}

/** Per-person rollup: which areas they are the go-to person for, and how exposed those are. */
function summarizePeople(areas, people) {
  const out = {};
  for (const [id, p] of Object.entries(people)) {
    out[id] = { id, name: p.name, active: p.active !== false, avatarUrl: p.avatarUrl || null, topExpertIn: [], knowsAreas: 0 };
  }
  for (const area of Object.values(areas)) {
    if (area.riskLevel === 'insufficient') continue;
    area.experts.forEach((e, i) => {
      const person = out[e.personId];
      if (!person) return;
      if (e.share >= DEFAULTS.knowledgeableShare) person.knowsAreas += 1;
      if (i === 0) person.topExpertIn.push({ areaId: area.id, share: e.share, riskLevel: area.riskLevel });
    });
  }
  return out;
}

/**
 * "What if these people are unavailable?" For every area they hold knowledge in,
 * measure how much is lost and whether anyone active is left to cover it.
 */
export function simulateAbsence(map, absentIds, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const absent = new Set(absentIds);
  const impacted = [];

  for (const area of Object.values(map.areas)) {
    if (area.riskLevel === 'insufficient') continue;
    const lostShare = area.experts.filter((e) => absent.has(e.personId)).reduce((s, e) => s + e.share, 0);
    if (lostShare <= 0) continue;

    const remaining = area.experts.filter((e) => !absent.has(e.personId) && map.people[e.personId]?.active !== false);
    const backup = remaining[0] || null;
    const backupShare = backup ? backup.share : 0;
    const coverage = backupShare < opts.knowledgeableShare ? 'uncovered' : backupShare < 0.25 ? 'thin' : 'covered';
    if (coverage === 'covered' && lostShare < 0.2) continue; // barely affected

    impacted.push({
      areaId: area.id,
      name: area.name,
      source: area.source,
      lostShare: round(lostShare, 4),
      coverage,
      backup: backup ? { personId: backup.personId, share: backup.share } : null,
      riskBefore: area.riskLevel,
    });
  }

  const order = { uncovered: 0, thin: 1, covered: 2 };
  impacted.sort((a, b) => order[a.coverage] - order[b.coverage] || b.lostShare - a.lostShare);
  return {
    absent: [...absent],
    impacted,
    summary: {
      uncovered: impacted.filter((i) => i.coverage === 'uncovered').length,
      thin: impacted.filter((i) => i.coverage === 'thin').length,
      covered: impacted.filter((i) => i.coverage === 'covered').length,
    },
  };
}

/**
 * Ranks the best people to ask about something that spans several areas
 * (e.g. a work item in project PLAT, component Web). Earlier areas weigh more.
 */
export function whoToAsk(map, areaIds, { exclude = [], limit = 5 } = {}) {
  const skip = new Set(exclude);
  const scores = new Map();
  areaIds.forEach((areaId, i) => {
    const area = map.areas[areaId];
    if (!area) return;
    const areaWeight = 1 / (i + 1);
    for (const e of area.experts) {
      if (skip.has(e.personId) || map.people[e.personId]?.active === false) continue;
      const s = scores.get(e.personId) || { personId: e.personId, score: 0, via: [] };
      s.score += e.share * areaWeight;
      s.via.push({ areaId, share: e.share, counts: e.counts, topItems: e.topItems, lastActive: e.lastActive });
      scores.set(e.personId, s);
    }
  });
  return [...scores.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Plain-language evidence line, e.g. "14 resolved work items · 6 comments · 2 pages written". */
export function describeCounts(counts, maxParts = 3) {
  return Object.keys(WEIGHTS)
    .filter((k) => counts?.[k])
    .slice(0, maxParts)
    .map((k) => `${counts[k]} ${KIND_LABELS[k][counts[k] === 1 ? 0 : 1]}`)
    .join(' · ');
}

function round(x, digits = 2) {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}
