import { invoke, router, Modal } from '@forge/bridge';

export const getSnapshot = () => invoke('getSnapshot').then((r) => r?.snapshot || null);
/** Resolves to { area, people } or null. */
export const getArea = (areaId) => invoke('getArea', { areaId }).then((r) => (r?.area ? r : null));

/** Resolves to { ranking, people } or null (no scan yet). */
export const whoKnowsIssue = (issueKey) => invoke('whoKnowsIssue', { issueKey }).then((r) => (r?.ranking ? r : null));
/** Resolves to { scanned, ranking, people }; ranking is null if the space isn't mapped. */
export const whoKnowsSpace = (spaceKey) => invoke('whoKnowsSpace', { spaceKey });
/** Resolves to { plan, projects }. */
export const getHandoffPlan = (personIds) => invoke('getHandoffPlan', { personIds });
/** Resolves to { created, skipped, failed }. */
export const createHandoffTasks = (args) => invoke('createHandoffTasks', args).then((r) => r?.result);

/**
 * Opens an area's detail in a native Jira modal (the same app bundle, rendered in
 * "modal mode"). `onClose` receives whatever the modal passes to view.close().
 */
export function openAreaModal(areaId, onClose) {
  new Modal({ resource: 'main', size: 'large', context: { areaId }, onClose }).open();
}
export const simulate = (personIds) => invoke('simulateAbsence', { personIds }).then((r) => r?.result || null);

/** Opens a work item or page. Relative paths (e.g. /browse/PLAT-1) stay on this site. */
export const openLink = (url) => url && router.open(url);

/**
 * Calls a resolver, retrying transient failures (dropped connections, timeouts) with backoff.
 * A scan makes dozens of calls; one network blip shouldn't throw the whole scan away.
 */
async function call(name, payload, { tries = 3, delay = 1000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await invoke(name, payload);
    } catch (e) {
      if (attempt >= tries) throw e;
      await new Promise((r) => setTimeout(r, delay * 2 ** (attempt - 1)));
    }
  }
}

/** Runs `worker` over `list` with at most `limit` calls in flight. */
async function pool(list, limit, worker) {
  let next = 0;
  const run = async () => {
    while (next < list.length) {
      const i = next++;
      await worker(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, run));
}

/**
 * Runs a full scan in small steps, reporting progress as it goes:
 *   1. Jira work items, 50 at a time
 *   2. Each person's Confluence content and teams, from Teamwork Graph
 *   3. Score everything and save the snapshot
 */
export async function runScan(onProgress) {
  const progress = { phase: 'starting', workItems: 0, peopleDone: 0, peopleTotal: 0, pages: 0 };
  const report = (patch) => onProgress({ ...Object.assign(progress, patch) });
  report({});

  const { scanId, personIds, projectKeys, perProject } = await call('startScan');
  report({ phase: 'jira', peopleTotal: personIds.length, spacesTotal: projectKeys.length, spacesDone: 0 });

  // Each Jira space, newest work first, up to `perProject` items.
  let n = 0;
  for (const projectKey of projectKeys) {
    let read = 0;
    let nextPageToken = null;
    do {
      const res = await call('scanJiraChunk', { scanId, n: n++, projectKey, nextPageToken });
      nextPageToken = res.nextPageToken;
      read += res.count;
      report({ workItems: progress.workItems + res.count, currentSpace: projectKey });
    } while (nextPageToken && read < perProject);
    report({ spacesDone: progress.spacesDone + 1 });
  }

  // Teamwork Graph rate-limits bursts, so go two at a time and give a busy lookup room to
  // recover (3, 6, 12, 24 seconds). A person who still can't be read is reported, not hidden.
  report({ phase: 'graph', skippedPeople: 0 });
  await pool(personIds, 2, async (accountId, i) => {
    try {
      const res = await call('scanPerson', { scanId, n: i, accountId }, { tries: 5, delay: 3000 });
      report({ peopleDone: progress.peopleDone + 1, pages: progress.pages + res.count });
    } catch {
      report({ peopleDone: progress.peopleDone + 1, skippedPeople: progress.skippedPeople + 1 });
    }
  });

  report({ phase: 'scoring' });
  const stats = await call('finalizeScan', { scanId });
  report({ phase: 'done' });
  return { ...stats, skippedPeople: progress.skippedPeople };
}
