import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAnalysisSource, sourceArgs, collectAnalysisEvidence,
  evidencePrompt } from './analysis_sources.mjs';

test('analysis sources validate argv and expand query context without a shell', async () => {
  const source = normalizeAnalysisSource({ id: 'sentry', name: 'Sentry',
    kind: 'errors', command: '/tmp/query-sentry',
    args: ['search', '{query}', '--issue', '{issue}'] });
  assert.deepEqual(sourceArgs(source, { query: 'payment 500', issue: 'api#42' }),
    ['search', 'payment 500', '--issue', 'api#42']);
  const calls = [];
  const evidence = await collectAnalysisEvidence([source],
    { query: 'payment 500', issue: 'api#42' }, async (...args) => {
      calls.push(args);
      return 'event id=abc';
    });
  assert.equal(calls[0][0], '/tmp/query-sentry');
  assert.deepEqual(calls[0][1], ['search', 'payment 500', '--issue', 'api#42']);
  assert.match(evidencePrompt(evidence), /event id=abc/);
  assert.throws(() => normalizeAnalysisSource({ ...source, args: 'search {query}' }),
    /mảng chuỗi/);
});

test('failed and disabled sources do not block other evidence', async () => {
  const sources = [
    { id: 'failed', name: 'Fail', kind: 'logs', command: 'missing', args: [], enabled: true },
    { id: 'off', name: 'Off', kind: 'logs', command: 'off', args: [], enabled: false },
  ];
  const evidence = await collectAnalysisEvidence(sources, {}, async () => {
    throw new Error('source unavailable');
  });
  assert.equal(evidence.length, 1);
  assert.equal(evidence[0].status, 'error');
  assert.match(evidencePrompt(evidence), /source unavailable/);
});
