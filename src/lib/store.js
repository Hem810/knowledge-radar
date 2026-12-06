/**
 * Storage layout (Forge Key-Value Store). Keys may only contain [a-zA-Z0-9:._ -#].
 *
 *   scan:<id>:people          people registry captured when the scan started
 *   scan:<id>:jira:<n>        one chunk of normalized Jira items (+ area metadata)
 *   scan:<id>:conf:<n>        one person's Confluence items (+ area metadata, teams)
 *   snapshot:index            latest results: summary of every area + people
 *   snapshot:area:<n>         full detail for one area (experts, evidence)
 *   handoff:index             handoff tasks this app created, keyed by area
 *
 * Scan chunks are deleted once a scan is finalized.
 */
import { kvs, WhereConditions } from '@forge/kvs';

export const keys = {
  scanPeople: (scanId) => `scan:${scanId}:people`,
  scanJira: (scanId, n) => `scan:${scanId}:jira:${n}`,
  scanConf: (scanId, n) => `scan:${scanId}:conf:${n}`,
  scanPrefix: (scanId) => `scan:${scanId}:`,
  index: 'snapshot:index',
  area: (n) => `snapshot:area:${n}`,
  summaryPrefix: 'snapshot:summary:', // area summaries, in parts (see splitBySize)
  summary: (n) => `snapshot:summary:${n}`,
  peoplePrefix: 'snapshot:people:', // people, in parts
  people: (n) => `snapshot:people:${n}`,
  handoffs: 'handoff:index', // { [areaId]: { key, holderId, backupId, createdAt } }
};

export const get = (key) => kvs.get(key);
export const set = (key, value) => kvs.set(key, value);

/** All key/value pairs whose key starts with `prefix`. */
export async function getAllByPrefix(prefix) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    out.push(...page.results);
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

/** Writes many keys, 20 at a time. */
export async function setMany(entries) {
  for (let i = 0; i < entries.length; i += 20) {
    await kvs.batchSet(entries.slice(i, i + 20).map(([key, value]) => ({ key, value })));
  }
}

/** Writes large values one at a time, so a single request never carries several big parts. */
export async function setEach(entries) {
  for (const [key, value] of entries) await kvs.set(key, value);
}

/** Deletes many keys, 20 at a time. */
export async function deleteMany(keyList) {
  for (let i = 0; i < keyList.length; i += 20) {
    await kvs.batchDelete(keyList.slice(i, i + 20).map((key) => ({ key })));
  }
}
