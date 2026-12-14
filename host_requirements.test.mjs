import test from 'node:test';
import assert from 'node:assert/strict';
import { hostRequirements } from './host_requirements.mjs';

test('host checklist distinguishes installed tools from connected accounts', async () => {
  const rows = await hostRequirements({
    run: async command => {
      if (command === 'git') return 'git version 2.50';
      throw new Error(`spawn ${command} ENOENT`);
    },
    cli: [{ id: 'claude', name: 'Claude Code', status: 'auth_required' }],
    connections: [], repos: [], analysisSources: [],
    nodeVersion: 'v22.0.0', platform: 'darwin',
  });
  assert.equal(rows.find(row => row.id === 'node').status, 'ready');
  assert.equal(rows.find(row => row.id === 'git').status, 'ready');
  assert.equal(rows.find(row => row.id === 'ai').status, 'missing');
  assert.equal(rows.find(row => row.id === 'lark_cli').status, 'missing');
  assert.equal(rows.find(row => row.id === 'work').status, 'missing');
});

test('connected connector with failed inbox remains unavailable', async () => {
  const rows = await hostRequirements({ run: async () => 'ok',
    cli: [{ id: 'codex', name: 'Codex CLI', status: 'ready' }],
    connections: [{ id: 'lark_personal', name: 'Lark', connected: true }],
    failedSources: ['lark_personal'], repos: [{ name: 'app' }] });
  assert.equal(rows.find(row => row.id === 'work').status, 'missing');
});
