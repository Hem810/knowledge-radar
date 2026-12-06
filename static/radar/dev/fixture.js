/**
 * A made-up organisation for the local preview, scored by the real engine.
 *
 * It deliberately covers cases the Atlassian demo site doesn't: an expert who has left,
 * healthy areas, a long area name, components, and a team large enough to need filtering.
 */
import { buildKnowledgeMap } from '../../../src/lib/engine.js';
import { summarizeArea, summarizeStats, byRisk, compactPeople } from '../../../src/lib/summary.js';

const DAY = 86400000;
const NOW = Date.now();

// Deterministic randomness, so the preview looks the same on every load.
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = (list) => list[Math.floor(rand() * list.length)];
const weighted = (weights) => {
  const entries = Object.entries(weights);
  let r = rand() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [id, w] of entries) if ((r -= w) <= 0) return id;
  return entries[0][0];
};

export const PEOPLE = {
  priya: { name: 'Priya Raman', active: true },
  tom: { name: 'Tom Becker', active: true },
  sofia: { name: 'Sofia Alvarez', active: true },
  kenji: { name: 'Kenji Watanabe', active: true },
  amara: { name: 'Amara Okafor', active: true },
  liam: { name: "Liam O'Connor", active: true },
  hannah: { name: 'Hannah Schmidt', active: true },
  diego: { name: 'Diego Torres', active: true },
  mei: { name: 'Mei Chen', active: true },
  noah: { name: 'Noah Fischer', active: true },
  zara: { name: 'Zara Ahmed', active: true },
  oscar: { name: 'Oscar Lindqvist', active: true },
  ines: { name: 'Inês Costa', active: true },
  ravi: { name: 'Ravi Kumar', active: true },
  gone1: { name: 'Former user', active: false },
  gone2: { name: 'Former user', active: false },
};
// A few extra people with little history, so pickers have to cope with a longer list.
['Ana Silva', 'Ben Carter', 'Chloe Martin', 'Dan Novak', 'Eva Rossi', 'Finn Walsh', 'Gina Park', 'Hugo Blanc'].forEach((name, i) => {
  PEOPLE[`extra${i}`] = { name, active: true };
});
for (const p of Object.values(PEOPLE)) p.avatarUrl = null;

export const VIEWER = 'tom';

const TEAMS = {
  priya: ['Payments', 'Platform Engineering'], tom: ['Web Platform'], sofia: ['Web Platform', 'Design Systems'],
  kenji: ['Mobile'], amara: ['Operations', 'SRE'], liam: ['Operations'], hannah: ['People Ops'],
  diego: ['Data'], mei: ['Data', 'Payments'], noah: ['Operations'], zara: ['Customer Success'], oscar: ['Customer Success'],
};

/** [areaId, name, source, parentId, items, daysSinceLastActivity, spreadDays, { person: weight }] */
const AREAS = [
  ['jira:PAY', 'Payments', 'jira', null, 0, 1, 400, null],
  ['jira:PAY/Checkout', 'Checkout', 'jira', 'jira:PAY', 70, 1, 300, { priya: 9, mei: 1.5, tom: 0.5 }],
  ['jira:PAY/Billing', 'Billing', 'jira', 'jira:PAY', 45, 3, 300, { priya: 4, mei: 3, diego: 1 }],
  ['jira:MOB', 'Mobile App', 'jira', null, 60, 40, 500, { kenji: 12, sofia: 1 }],
  ['jira:WEB', 'Web Platform', 'jira', null, 0, 2, 500, null],
  ['jira:WEB/Auth', 'Authentication', 'jira', 'jira:WEB', 40, 20, 600, { gone1: 6, tom: 2, sofia: 1 }],
  ['jira:WEB/Frontend', 'Frontend', 'jira', 'jira:WEB', 90, 2, 400, { tom: 4, sofia: 4, ravi: 1.5 }],
  ['jira:OPS', 'Operations', 'jira', null, 0, 1, 500, null],
  ['jira:OPS/Incidents', 'Incident Response', 'jira', 'jira:OPS', 80, 1, 400, { amara: 2, liam: 2, noah: 2, ines: 2, ravi: 2 }],
  ['jira:OPS/Infra', 'Infrastructure', 'jira', 'jira:OPS', 65, 6, 500, { amara: 5, liam: 2, noah: 1 }],
  ['jira:DATA', 'Data Pipeline', 'jira', null, 55, 4, 400, { diego: 7, mei: 2 }],
  ['jira:HR', 'People Operations', 'jira', null, 30, 420, 300, { hannah: 10, zara: 0.5 }],
  ['jira:CSR', 'Customer Success and Renewals Operations', 'jira', null, 35, 5, 300, { zara: 4, oscar: 3.5, hannah: 0.5 }],
  ['jira:LEGAL', 'Legal', 'jira', null, 2, 90, 100, { hannah: 1 }],
  ['conf:PAY', 'Payments Runbooks', 'confluence', null, 18, 30, 400, { priya: 10 }],
  ['conf:ENG', 'Engineering Handbook', 'confluence', null, 40, 3, 600, { tom: 2, sofia: 2, amara: 2, kenji: 2, diego: 2, mei: 2, liam: 2 }],
  ['conf:MOB', 'Mobile Guides', 'confluence', null, 12, 200, 400, { kenji: 6, gone2: 3 }],
  ['conf:OPS', 'On-call Playbooks', 'confluence', null, 24, 8, 500, { amara: 3, liam: 3, noah: 2 }],
];

const VERBS = ['Fix', 'Add', 'Update', 'Investigate', 'Refactor', 'Document', 'Remove', 'Migrate', 'Speed up', 'Handle'];
const NOUNS = {
  PAY: ['retry logic for card payments', 'refund webhook', 'invoice PDF layout', 'currency rounding', '3-D Secure fallback', 'payout reconciliation'],
  MOB: ['offline sync', 'push notification opt-in', 'iOS crash on launch', 'dark mode colors', 'deep links', 'app store screenshots'],
  WEB: ['session timeout', 'SSO login redirect', 'password reset email', 'React upgrade', 'bundle size', 'accessibility of menus'],
  OPS: ['disk alerts on db-2', 'Kubernetes node pool', 'backup restore drill', 'TLS certificate renewal', 'pager rota', 'load balancer health checks'],
  DATA: ['nightly ETL job', 'warehouse schema', 'duplicate events', 'late-arriving data', 'dashboard freshness'],
  HR: ['onboarding checklist', 'leave policy page', 'payroll export', 'benefits enrolment'],
  CSR: ['renewal reminders', 'health score', 'churn report', 'QBR template'],
  LEGAL: ['DPA template', 'contract review queue'],
};
const nounsFor = (areaId) => NOUNS[areaId.split(':')[1].split('/')[0]] || NOUNS.WEB;

let counter = 1;
function makeItems() {
  const items = [];
  const areaMeta = {};
  for (const [id, name, source, parentId, count, lastDays, spread, weights] of AREAS) {
    areaMeta[id] = { name, source, parentId };
    if (!weights) continue;
    const key = id.split(':')[1].split('/')[0];
    for (let i = 0; i < count; i++) {
      const at = new Date(NOW - (lastDays + (i === 0 ? 0 : rand() * spread)) * DAY).toISOString();
      const who = weighted(weights);
      const other = weighted({ ...weights, [who]: 0.3 });
      const title = `${pick(VERBS)} ${pick(nounsFor(id))}`;
      if (source === 'jira') {
        const itemKey = `${key}-${counter++}`;
        const contributions = [[who, rand() < 0.75 ? 'resolvedAssignee' : 'openAssignee', at], [other, 'reporter', at]];
        if (rand() < 0.6) contributions.push([weighted(weights), 'comment', at]);
        if (rand() < 0.3) contributions.push([who, 'worklog', at]);
        items.push({ id: itemKey, kind: 'issue', title, url: `/browse/${itemKey}`, areas: parentId ? [parentId, id] : [id], contributions });
      } else {
        const pageId = `page-${counter++}`;
        const contributions = [[who, 'pageCreated', at]];
        if (rand() < 0.35) contributions.push([other, 'pageLastEditor', at]);
        items.push({ id: pageId, kind: 'page', title: `${title[0].toUpperCase()}${title.slice(1)}`, url: `https://example.atlassian.net/wiki/pages/${pageId}`, areas: [id], contributions });
      }
    }
  }
  return { items, areaMeta };
}

/** The scored map plus the snapshot the UI receives from getSnapshot. */
export function buildFixture() {
  seed = 42;
  counter = 1;
  const { items, areaMeta } = makeItems();
  const map = buildKnowledgeMap(items, PEOPLE, areaMeta);
  for (const [id, teams] of Object.entries(TEAMS)) if (map.people[id]) map.people[id].teams = teams;
  const areaList = Object.values(map.areas).sort(byRisk);
  const snapshot = {
    generatedAt: new Date(NOW - 2 * 3600 * 1000).toISOString(),
    stats: summarizeStats(areaList, items, PEOPLE),
    areas: areaList.map(summarizeArea),
    people: compactPeople(map.people),
    handoffs: {},
    changes: {
      since: new Date(NOW - 7 * DAY).toISOString(),
      areas: {
        'jira:OPS/Infra': { from: 'medium', to: 'high' },
        'jira:WEB/Frontend': { from: 'high', to: 'medium' },
        'conf:OPS': { from: null, to: 'medium' },
      },
    },
  };
  return { map, snapshot };
}

/** Work item shown in the issue-panel preview. */
export const ISSUE = {
  key: 'PAY-42',
  summary: 'Card payments fail when 3-D Secure times out',
  projectKey: 'PAY',
  components: ['Checkout'],
  participants: [
    { personId: 'tom', roles: ['assignee'] },
    { personId: 'mei', roles: ['reporter', 'commented'] },
  ],
};
