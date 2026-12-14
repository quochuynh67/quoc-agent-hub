import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLogQuery, queryGrafana, findIdentifier } from './grafana_loki.mjs';

test('Loki query uses a bounded CID filter and a configured stream', () => {
  assert.match(buildLogQuery('{service="backend"}', 'Bug cid=4364').expression, /^\{service="backend"\} \|~ ".*4364.*"$/);
  assert.throws(() => buildLogQuery('{}', 'cid=4364'), /selector/);
});

test('TraceId is preferred over CID when both appear in a report', () => {
  const trace = '866efa847bd2ef185362aa45558cda32';
  assert.deepEqual(findIdentifier(`cid=4364 trace_id: ${trace}`), { kind: 'trace', value: trace });
  assert.deepEqual(findIdentifier(`bare ${trace} here`), { kind: 'trace', value: trace });
  assert.equal(buildLogQuery('{a="b"}', `traceId=${trace}`).expression, `{a="b"} |= "${trace}"`);
});

function fakeBifrost(log) {
  return async (url, options) => {
    const body = JSON.parse(options.body);
    log.push({ url: String(url), headers: options.headers, body });
    const headers = new Headers({ 'content-type': 'application/json', 'mcp-session-id': 'sess-1' });
    if (body.method === 'initialize') {
      return { ok: true, headers, text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }) };
    }
    if (body.method === 'notifications/initialized') {
      return { ok: true, headers, text: async () => '' };
    }
    const payload = { streams: [{ labels: { service_name: 'welly-talk' },
      lines: [{ timestamp: '123', line: 'error cid=4364' }] }] };
    return { ok: true, headers, text: async () => `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 2,
      result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } })}\n\n` };
  };
}

test('Loki query goes through Bifrost MCP with the key only in the header', async () => {
  const log = [];
  const result = await queryGrafana('cid=4364', { selector: '{service="backend"}', key: 'sk-bf-secret',
    fetcher: fakeBifrost(log) });
  const call = log.find(item => item.body.method === 'tools/call');
  assert.equal(call.body.params.name, 'Grafana-query_loki_logs');
  assert.match(call.body.params.arguments.logql, /^\{service="backend"\} \|~ ".*4364.*"$/);
  assert.equal(call.body.params.arguments.limit, 40);
  assert.equal(result.identifier.kind, 'id');
  assert.equal(call.headers['x-bf-vk'], 'sk-bf-secret');
  assert.equal(call.headers['mcp-session-id'], 'sess-1');
  assert.equal(result.lines[0].content, 'error cid=4364');
  assert.equal(result.services[0], 'welly-talk');
  assert.doesNotMatch(JSON.stringify(result), /sk-bf-secret/);
});

test('Missing Bifrost key fails with a clear message', async () => {
  await assert.rejects(queryGrafana('cid=4364', { selector: '{service="backend"}', key: '',
    fetcher: fakeBifrost([]) }), /khóa Bifrost/);
});

test('chat record IDs from a report become one regex query over conversation IDs', () => {
  const report = 'Chat record ID:2130740070636851200 u19055T1 and Chat record ID:2130740391303983104';
  assert.deepEqual(findIdentifier(report).kind, 'chat_record');
  assert.equal(buildLogQuery('{a="b"}', report).expression,
    '{a="b"} |~ "2130740070636851200|2130740391303983104"');
});

test('Loki query tries a 1 hour window first and widens to 6 hours only when empty', async () => {
  const windows = [];
  const base = fakeBifrost([]);
  const fetcher = async (url, options) => {
    const body = JSON.parse(options.body);
    if (body.method !== 'tools/call') return base(url, options);
    windows.push(body.params.arguments.startRfc3339);
    return { ok: true, headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => JSON.stringify({ jsonrpc: '2.0', id: 2,
        result: { content: [{ type: 'text', text: JSON.stringify({ streams: [] }) }] } }) };
  };
  const result = await queryGrafana('cid=4364', { selector: '{service="backend"}', key: 'k', fetcher });
  assert.deepEqual(windows, ['now-1h', 'now-6h']);
  assert.equal(result.window, 'now-6h');
});

test('Loki query stays at 1 hour when the first window already has lines', async () => {
  const log = [];
  const result = await queryGrafana('cid=4364', { selector: '{service="backend"}', key: 'k', fetcher: fakeBifrost(log) });
  const calls = log.filter(item => item.body.method === 'tools/call');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.params.arguments.startRfc3339, 'now-1h');
  assert.equal(result.window, 'now-1h');
});

test('a conversation ID from a bug report is found and matched as a whole number', () => {
  const found = findIdentifier('Bug khi chat, conversation id: 735412998877665544');
  assert.equal(found.kind, 'chat_record');
  assert.deepEqual(found.values, ['735412998877665544']);
  assert.equal(buildLogQuery('{service="backend"}', 'cid=752').expression, '{service="backend"} |~ "\\\\b752\\\\b"');
});

test('a report without any ID is skipped without an error so other sources still count', async () => {
  const result = await queryGrafana('Nút gửi bị mờ trên trang chat', { selector: '{service="backend"}', key: 'k',
    fetcher: async () => { throw new Error('should not be called'); } });
  assert.equal(result.skipped, true);
  assert.equal(result.count, 0);
  assert.match(result.reason, /chưa tra log/);
});
