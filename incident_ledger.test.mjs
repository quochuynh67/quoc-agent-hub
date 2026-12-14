import test from 'node:test';
import assert from 'node:assert/strict';
import { incidentKey, incidentStateForJob, updateIncident } from './incident_ledger.mjs';

test('duplicate event updates one incident without replacing its first receipt', () => {
  const first = updateIncident(null, { source: 'lark_personal', id: 'om_1',
    targetId: 'oc_1', text: 'Bug đăng nhập' }, '2026-12-14T01:00:00Z');
  const repeat = updateIncident(first, { source: 'lark_personal', id: 'om_1',
    targetId: 'oc_1', state: 'investigating', jobId: 'job_1' }, '2026-12-14T01:01:00Z');
  assert.equal(incidentKey(first), incidentKey(repeat));
  assert.equal(repeat.receivedAt, first.receivedAt);
  assert.equal(repeat.summary, 'Bug đăng nhập');
  assert.equal(repeat.jobId, 'job_1');
  assert.equal(repeat.state, 'investigating');
});

test('restart and failed review require attention; confirmed replies are recorded', () => {
  assert.equal(incidentStateForJob({ status: 'interrupted' }), 'needs_attention');
  assert.equal(incidentStateForJob({ status: 'completed', reply: { status: 'review_blocked' } }), 'needs_attention');
  assert.equal(incidentStateForJob({ status: 'completed', reply: { status: 'sent' } }), 'replied');
  assert.equal(incidentStateForJob({ status: 'completed', reply: { status: 'watching' } }), 'watching');
  assert.equal(incidentKey({ source: 'lark_personal' }), null);
});
