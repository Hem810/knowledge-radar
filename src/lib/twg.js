/**
 * Teamwork Graph collector.
 *
 * Teamwork Graph links people to the content they create and maintain across Atlassian
 * products. We use it to find, for each person, the Confluence pages and blog posts they
 * wrote (plus who last edited and owns them), and which teams they belong to.
 *
 * Teamwork Graph calls always run as the current user, so results respect their permissions.
 * Operation names must be shaped like `<company>_<operation>`.
 */
import api from '@forge/api';

const userAri = (accountId) => `ari:cloud:identity::user/${accountId}`;

const PERSON = '... on AtlassianUser { accountId name }';

const Q_USER_CONTENT = `query radar_userContent($userId: ID!, $after: String) {
  atlassianUserContent(userId: $userId, roles: [CREATED], since: "P3650D", first: 25, after: $after) {
    edges {
      node {
        __typename
        ... on ConfluencePage {
          id title webUrl createdAt lastUpdatedAt
          space { key name }
          lastEditor { ${PERSON} }
          owner { ${PERSON} }
        }
        ... on ConfluenceBlogPost {
          id title createdAt lastUpdatedAt
          space { key name }
          lastEditor { ${PERSON} }
          owner { ${PERSON} }
        }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

const Q_USER_TEAMS = `query radar_userTeams($userId: ID!) {
  atlassianUserInTeams(userId: $userId, first: 10) {
    edges { node { ... on AtlassianTeam { id displayName } } }
  }
}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Sorts a Teamwork Graph response into:
 * - 'ok': there is data (possibly alongside minor errors);
 * - 'rateLimited': throttled;
 * - 'unavailable': a server error with no data. Teamwork Graph sometimes answers HTTP 200
 *   with errors and a null result for a person who does have content, so a missing result
 *   with errors must not be read as "this person wrote nothing".
 */
export function classifyResponse(status, json) {
  const errors = json?.errors || [];
  if (status === 429 || errors.some((e) => /rate limit|too many requests/i.test(e.message || ''))) return 'rateLimited';
  const hasData = Object.values(json?.data || {}).some((v) => v != null);
  if (hasData) return 'ok';
  if (status >= 500 || errors.length || !json) return 'unavailable';
  return 'ok';
}

/**
 * Runs a Teamwork Graph query, backing off and retrying when it is rate-limited or
 * briefly unavailable. If it still fails, throws an error with code RATE_LIMITED or
 * UNAVAILABLE so the scan can retry the person later instead of losing their content.
 */
async function query(graphql, variables, { tries = 4 } = {}) {
  for (let attempt = 1; ; attempt++) {
    const res = await api.asUser().requestTeamworkGraph(graphql, variables);
    const json = await res.json().catch(() => null);
    const kind = classifyResponse(res.status, json);
    if (kind === 'ok') return json?.data;
    if (attempt < tries) {
      await sleep(500 * 2 ** attempt + Math.random() * 250); // ~1s, 2s, 4s (+ jitter)
      continue;
    }
    const detail = (json?.errors || []).map((e) => e.message).join('; ').slice(0, 300);
    const err = new Error(kind === 'rateLimited' ? 'Teamwork Graph is busy (rate limited)' : `Teamwork Graph is unavailable${detail ? `: ${detail}` : ` (HTTP ${res.status})`}`);
    err.code = kind === 'rateLimited' ? 'RATE_LIMITED' : 'UNAVAILABLE';
    throw err;
  }
}

/**
 * Confluence content a person created, as engine items (one area per Confluence space).
 * Pages are capped at `maxPages` × 25 per person to keep scans fast.
 */
export async function fetchContentCreatedBy(accountId, areaMeta, { maxPages = 8 } = {}) {
  const items = [];
  let after = null;
  for (let i = 0; i < maxPages; i++) {
    const data = await query(Q_USER_CONTENT, { userId: userAri(accountId), after });
    const conn = data?.atlassianUserContent;
    if (!conn) break;
    for (const { node } of conn.edges || []) {
      const item = normalizeContent(node, accountId, areaMeta);
      if (item) items.push(item);
    }
    if (!conn.pageInfo?.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return items;
}

function normalizeContent(node, creatorId, areaMeta) {
  if (!node?.space?.key) return null;
  const area = `conf:${node.space.key}`;
  areaMeta[area] = { name: node.space.name || node.space.key, source: 'confluence', key: node.space.key };
  const contributions = [[creatorId, 'pageCreated', node.createdAt]];
  if (node.lastEditor?.accountId) contributions.push([node.lastEditor.accountId, 'pageLastEditor', node.lastUpdatedAt || node.createdAt]);
  if (node.owner?.accountId) contributions.push([node.owner.accountId, 'pageOwner', node.lastUpdatedAt || node.createdAt]);
  return {
    id: node.id,
    kind: 'page',
    title: node.title,
    url: node.webUrl || null,
    areas: [area],
    contributions,
  };
}

/** Teams a person belongs to, e.g. [{ id, name: 'Team Atlas' }]. */
export async function fetchTeams(accountId) {
  const data = await query(Q_USER_TEAMS, { userId: userAri(accountId) });
  return (data?.atlassianUserInTeams?.edges || [])
    .map(({ node }) => node && { id: node.id, name: node.displayName })
    .filter(Boolean);
}
