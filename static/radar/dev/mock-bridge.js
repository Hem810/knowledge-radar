/**
 * Local stand-in for @forge/bridge (used by `npm run mock`).
 *
 * URL parameters choose what to preview:
 *   ?surface=issue        the work item panel ("Who knows this best?")
 *   ?surface=byline       the Confluence page byline ("Who knows this space?"), ?space=PAY
 *   ?modal=<areaId>       the area detail modal on its own
 *   ?state=empty          a site that has never been scanned
 *   ?theme=dark           Atlassian's dark theme (light is the default)
 *   ?latency=0            answer instantly (default: a realistic 150 to 400 ms)
 */
import { simulateAbsence } from '../../../src/lib/engine.js';
import { buildHandoffPlan } from '../../../src/lib/handoff.js';
import { rankForIssue } from '../../../src/lib/issue.js';
import { rankForSpace } from '../../../src/lib/space.js';
import { buildFixture, ISSUE, VIEWER } from './fixture.js';
import tokens from './tokens.css?inline';

const params = new URLSearchParams(location.search);
const latency = params.has('latency') ? Number(params.get('latency')) : null;
const wait = (ms) => new Promise((r) => setTimeout(r, latency ?? ms));

let { map, snapshot } = buildFixture();
let scanned = params.get('state') !== 'empty';
// One handoff already finished and one in progress, so both tags show in the preview.
const handoffs = { 'jira:DATA': { key: 'DATA-7', status: 'done' } };

const subset = (ids) => Object.fromEntries([...ids].filter((id) => map.people[id]).map((id) => [id, map.people[id]]));

const resolvers = {
  getSnapshot: () => ({ snapshot: scanned ? { ...snapshot, handoffs } : null }),
  getArea: ({ areaId }) => {
    const area = map.areas[areaId];
    if (!area) return { area: null };
    const parentName = area.parentId ? map.areas[area.parentId]?.name || null : null;
    return { area: { ...area, parentName }, people: subset(area.experts.map((e) => e.personId)) };
  },
  simulateAbsence: ({ personIds }) => ({ result: simulateAbsence(map, personIds || []) }),
  whoKnowsIssue: () => {
    if (!scanned) return { ranking: null };
    const ranking = rankForIssue(map, ISSUE, VIEWER);
    const ids = [...ranking.experts.map((e) => e.personId), ...ranking.onThisItem.map((p) => p.personId), ...ranking.areas.map((a) => a.top?.personId)];
    return { ranking, people: subset(new Set(ids.filter(Boolean))) };
  },
  whoKnowsSpace: ({ spaceKey }) => {
    if (!scanned) return { scanned: false, ranking: null };
    const ranking = rankForSpace(map, spaceKey, VIEWER);
    if (!ranking) return { scanned: true, ranking: null };
    const ids = [...ranking.experts.map((e) => e.personId), ranking.space.top?.personId, ...ranking.related.map((r) => r.top?.personId)];
    return { scanned: true, ranking, people: subset(new Set(ids.filter(Boolean))) };
  },
  getHandoffPlan: ({ personIds }) => ({
    plan: buildHandoffPlan(map, personIds || []),
    projects: snapshot.areas.filter((a) => a.source === 'jira' && !a.parentId).map((a) => ({ key: a.id.slice(5), name: a.name })),
  }),
  createHandoffTasks: async ({ areaIds, projectKey, perSpace }) => {
    await wait(900);
    const start = 300 + Object.keys(handoffs).length;
    const created = areaIds.map((areaId, i) => {
      const own = areaId.startsWith('jira:') ? areaId.slice(5).split('/')[0] : null;
      const key = `${perSpace && own ? own : projectKey}-${start + i}`;
      handoffs[areaId] = { key, status: 'open' };
      return { key, url: `/browse/${key}`, areaId };
    });
    return { result: { created, skipped: [], failed: [] } };
  },
  // A pretend scan, slow enough to see the progress UI.
  startScan: () => ({
    scanId: 'mock',
    personIds: Object.keys(map.people).slice(0, 14),
    projectKeys: ['DATA', 'HR', 'LEGAL', 'MOB', 'OPS', 'PAY', 'WEB', 'CSR'],
    perProject: 500,
  }),
  scanJiraChunk: async ({ n }) => {
    await wait(350);
    return { count: 60 + ((n * 37) % 40), nextPageToken: n % 3 === 0 ? `page-${n}` : null };
  },
  scanPerson: async ({ n }) => {
    await wait(300);
    return { count: (n * 7) % 13, teams: 1 };
  },
  finalizeScan: async () => {
    await wait(1200);
    ({ map, snapshot } = buildFixture());
    snapshot.generatedAt = new Date().toISOString();
    scanned = true;
    return snapshot.stats;
  },
};

export async function invoke(name, payload = {}) {
  await wait(150 + Math.random() * 250);
  const fn = resolvers[name];
  if (!fn) throw new Error(`No resolver called ${name}`);
  return structuredClone(await fn(payload));
}

function context() {
  if (params.get('modal')) return { extension: { modal: { areaId: params.get('modal') } } };
  if (params.get('surface') === 'byline') {
    return {
      // Confluence's module ids don't contain the app id, unlike Jira's.
      localId: '1f8b5c2e-0d4a-4e6b-9a51-7c2d3e4f5a6b',
      environmentId: 'env-id',
      extension: { type: 'confluence:contentBylineItem', space: { key: params.get('space') || 'PAY' }, content: { id: '1' } },
    };
  }
  if (params.get('surface') === 'issue') {
    return {
      localId: 'ari:cloud:ecosystem::extension/app-id/env-id/static/knowledge-radar-issue',
      extension: { type: 'jira:issueContext', issue: { key: ISSUE.key } },
    };
  }
  return { extension: { type: 'jira:globalPage' } };
}

export const view = {
  getContext: async () => context(),
  theme: {
    // Forge injects Atlassian's design tokens and marks the color mode on <html>.
    enable: async () => {
      const style = document.createElement('style');
      style.textContent = tokens;
      document.head.appendChild(style);
      document.documentElement.setAttribute('data-color-mode', params.get('theme') === 'dark' ? 'dark' : 'light');
    },
  },
  close: async (payload) => window.parent.postMessage({ mockModalClose: true, payload }, '*'),
};

export const router = {
  open: async (url) => console.info('[mock] router.open', url),
  navigate: async (url) => console.info('[mock] router.navigate', url),
};

/** Mimics Jira's modal: a blanket and a centered frame showing the same app in modal mode. */
export class Modal {
  constructor({ context: ctx = {}, onClose, size = 'medium' }) {
    this.ctx = ctx;
    this.onClose = onClose;
    this.width = { small: 400, medium: 600, large: 800, xlarge: 968 }[size] || 600;
  }
  async open() {
    const blanket = document.createElement('div');
    blanket.style.cssText = 'position:fixed;inset:0;background:var(--ds-blanket,#050C1F75);display:flex;align-items:flex-start;justify-content:center;padding:60px 16px;z-index:1000';
    const frame = document.createElement('iframe');
    const url = new URL(location.href);
    url.searchParams.set('modal', this.ctx.areaId);
    url.searchParams.delete('surface');
    frame.src = url.toString();
    frame.title = 'Area details';
    frame.style.cssText = `width:${this.width}px;max-width:100%;height:calc(100vh - 120px);border:0;border-radius:12px;background:var(--ds-surface-overlay,#fff);box-shadow:var(--ds-shadow-overlay)`;
    blanket.appendChild(frame);
    document.body.appendChild(blanket);
    const onMessage = (e) => {
      if (!e.data?.mockModalClose) return;
      window.removeEventListener('message', onMessage);
      blanket.remove();
      this.onClose?.(e.data.payload);
    };
    window.addEventListener('message', onMessage);
    blanket.addEventListener('click', (e) => e.target === blanket && onMessage({ data: { mockModalClose: true } }));
  }
}
