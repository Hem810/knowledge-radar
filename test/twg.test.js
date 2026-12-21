import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyResponse } from '../src/lib/twg.js';

const content = (edges) => ({ data: { atlassianUserContent: { edges, pageInfo: { hasNextPage: false } } } });

test('classifyResponse accepts data, including an empty result', () => {
  assert.equal(classifyResponse(200, content([{ node: { id: 'p1' } }])), 'ok');
  assert.equal(classifyResponse(200, content([])), 'ok');
  assert.equal(classifyResponse(200, { data: { atlassianUserContent: null } }), 'ok');
});

test('classifyResponse treats a null result with errors as unavailable, not as no content', () => {
  // Seen on a live site: HTTP 200, errors, and a null result for a person who has pages.
  const json = {
    data: { atlassianUserContent: null },
    errors: [{ message: 'An operation is not implemented: In evaluation not implemented yet', extensions: { classification: 'OperationNotSupported' } }],
  };
  assert.equal(classifyResponse(200, json), 'unavailable');
  assert.equal(classifyResponse(200, { data: null, errors: [{ message: 'Internal error' }] }), 'unavailable');
  assert.equal(classifyResponse(502, null), 'unavailable');
});

test('classifyResponse spots rate limits', () => {
  assert.equal(classifyResponse(429, null), 'rateLimited');
  assert.equal(classifyResponse(200, { data: null, errors: [{ message: 'Rate limit exceeded' }] }), 'rateLimited');
  assert.equal(classifyResponse(200, { data: null, errors: [{ message: 'Too many requests' }] }), 'rateLimited');
});

test('classifyResponse keeps data that comes with minor errors', () => {
  const json = { ...content([{ node: { id: 'p1' } }]), errors: [{ message: 'A nested field could not be resolved' }] };
  assert.equal(classifyResponse(200, json), 'ok');
});
