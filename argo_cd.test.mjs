import test from 'node:test';
import assert from 'node:assert/strict';
import { readArgoApplications, summarizeArgoApplications } from './argo_cd.mjs';

const payload = { items: [
  { metadata: { name: 'cs-chat-prod' }, spec: { project: 'cs',
    destination: { namespace: 'production' }, source: { repoURL: 'https://git.example/cs-chat.git' } },
    status: { sync: { status: 'Synced', revision: 'abc123' }, health: { status: 'Healthy' },
      reconciledAt: '2026-12-13T00:00:00Z', summary: { images: ['chat@sha256:abc'] } } },
  { metadata: { name: 'billing-dev' }, spec: { project: 'billing' }, status: {} },
] };

test('Argo evidence prioritizes relevant apps and keeps observed revision distinct', () => {
  const result = summarizeArgoApplications(payload, 'chat bug');
  assert.equal(result.total, 2);
  assert.equal(result.matched, 1);
  assert.equal(result.applications[0].name, 'cs-chat-prod');
  assert.equal(result.applications[0].syncRevision, 'abc123');
  assert.equal(result.applications[0].health, 'Healthy');
  assert.equal(result.applications[1].health, 'Unknown');
  const secret = summarizeArgoApplications({ items: [{ metadata: { name: 'private' },
    spec: { source: { repoURL: 'https://user:secret@git.example/repo.git?token=hidden' } } }] });
  assert.doesNotMatch(JSON.stringify(secret), /secret|hidden/);
});

test('Argo adapter uses read-only application endpoint and rejects HTTP URLs', async () => {
  let called;
  const result = await readArgoApplications('https://argocd.example/applications', 'chat', {
    token: 'test-token', fetcher: async (url, options) => {
      called = { url: url.toString(), method: options.method || 'GET', auth: options.headers.Authorization };
      return { ok: true, json: async () => payload };
    },
  });
  assert.equal(called.url, 'https://argocd.example/api/v1/applications');
  assert.equal(called.method, 'GET');
  assert.equal(called.auth, 'Bearer test-token');
  assert.equal(result.total, 2);
  await assert.rejects(readArgoApplications('http://argocd.example', '', { token: 'test-token' }), /HTTPS/);
});
