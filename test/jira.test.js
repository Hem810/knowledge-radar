import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIssue, keepRecent, isPerson } from '../src/lib/jira.js';

const user = (accountId, displayName, extra = {}) => ({ accountId, displayName, accountType: 'atlassian', active: true, ...extra });

test('isPerson rejects apps, customers and bot-like accounts', () => {
  assert.equal(isPerson(user('1', 'Alana Grant')), true);
  assert.equal(isPerson(user('2', 'field-demo-bot')), false);
  assert.equal(isPerson(user('3', 'provision-fy26-4-bot')), false);
  assert.equal(isPerson(user('4', 'OneAtlassian Bitbucket')), false);
  assert.equal(isPerson({ accountId: '5', displayName: 'Automation for Jira', accountType: 'app' }), false);
  assert.equal(isPerson({ accountId: '6', displayName: 'A customer', accountType: 'customer' }), false);
  assert.equal(isPerson(user('7', 'Abbot Smith')), true); // "bot" inside a word is fine
});

test('normalizeIssue maps a work item to areas and weighted contributions', () => {
  const areaMeta = {};
  const item = normalizeIssue(
    {
      key: 'PLAT-7',
      fields: {
        summary: 'Rotate TLS certificates',
        project: { key: 'PLAT', name: 'Platform Development' },
        components: [{ name: 'Infrastructure' }],
        status: { statusCategory: { key: 'done' } },
        created: '2026-01-01T00:00:00.000+0000',
        updated: '2026-02-01T00:00:00.000+0000',
        resolutiondate: '2026-01-20T00:00:00.000+0000',
        assignee: user('alana', 'Alana Grant'),
        reporter: user('mitch', 'Mitch Davis'),
        comment: { comments: [{ author: user('jen', 'Jennifer Evans'), created: '2026-01-05T00:00:00.000+0000' }] },
        worklog: { worklogs: [] },
      },
      changelog: { histories: [{ author: { accountId: 'bot', displayName: 'Automation for Jira', accountType: 'app' }, created: '2026-01-02T00:00:00.000+0000' }] },
    },
    areaMeta,
  );

  assert.deepEqual(item.areas, ['jira:PLAT', 'jira:PLAT/Infrastructure']);
  assert.equal(areaMeta['jira:PLAT/Infrastructure'].parentId, 'jira:PLAT');
  assert.equal(areaMeta['jira:PLAT'].name, 'Platform Development');
  const kinds = Object.fromEntries(item.contributions.map(([who, kind]) => [who, kind]));
  assert.deepEqual(kinds, { alana: 'resolvedAssignee', mitch: 'reporter', jen: 'comment' });
  assert.equal(item.url, '/browse/PLAT-7');
});

test('keepRecent keeps only the newest few contributions per person and kind', () => {
  const many = Array.from({ length: 12 }, (_, i) => ['alana', 'update', `2026-01-${String(i + 1).padStart(2, '0')}`]);
  const kept = keepRecent([...many, ['alana', 'comment', '2026-01-01']], 5);
  assert.equal(kept.filter((c) => c[1] === 'update').length, 5);
  assert.equal(kept.find((c) => c[1] === 'update')[2], '2026-01-12');
  assert.equal(kept.filter((c) => c[1] === 'comment').length, 1);
});
