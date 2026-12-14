import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuotaProbe, parseQuotaReport, quotaErrorKind,
  quotaRows } from './quota_status.mjs';

test('quota probes accept safe commands and only numeric reports', () => {
  assert.deepEqual(normalizeQuotaProbe({ id: 'claude', command: '/usr/local/bin/quota',
    args: ['--json'] }).args, ['--json']);
  assert.throws(() => normalizeQuotaProbe({ id: 'bad', command: 'echo\nsecret' }),
    /không hợp lệ/);
  assert.deepEqual(parseQuotaReport('{"remaining":3,"limit":10,"unit":"requests","resetAt":"2026-12-08T00:00:00Z"}'), {
    remaining: 3, limit: 10, used: null, unit: 'requests',
    resetAt: '2026-12-08T00:00:00.000Z', status: 'measured',
  });
  assert.equal(parseQuotaReport('{"used":10,"limit":10}').status, 'limited');
  assert.throws(() => parseQuotaReport('{"remaining":"secret"}'), /hợp lệ/);
});

test('quota rows distinguish observed limits from unknown remaining capacity', () => {
  assert.equal(quotaErrorKind('This month\'s API call quota has been exceeded'), 'limited');
  const rows = quotaRows({
    connections: [{ id: 'lark_personal', name: 'Lark', connected: true,
      profile: 'huynh-quoc', appId: 'cli_example' }],
    cli: [{ id: 'claude', name: 'Claude', status: 'ready' },
      { id: 'codex', name: 'Codex', status: 'ready' }],
    gitlabRepos: [{ remoteKey: 'git.example.com/team/app', name: 'app' }],
    analysisSources: [{ id: 'sentry', name: 'Sentry', kind: 'errors', enabled: true }],
    inboxErrorsBySource: { lark_personal: ['Lark API trả mã 99991403'] },
    providerFailures: { claude: { status: 'limited', detail: 'usage limit reached' } },
    probeResults: { codex: { status: 'measured', remaining: 4, limit: 20,
      used: 16, unit: 'requests', resetAt: null } },
  });
  assert.equal(rows.find(item => item.id === 'lark_personal').status, 'limited');
  assert.equal(rows.find(item => item.id === 'lark_personal').appId, 'cli_example');
  assert.equal(rows.find(item => item.id === 'claude').status, 'limited');
  assert.equal(rows.find(item => item.id === 'codex').remaining, 4);
  assert.equal(rows.find(item => item.id === 'gitlab:git.example.com/team/app').status, 'unknown');
  assert.equal(rows.find(item => item.id === 'sentry').status, 'unknown');
});
