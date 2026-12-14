import test from 'node:test';
import assert from 'node:assert/strict';
import { startSlackSocketStream } from './slack_socket_stream.mjs';

test('Socket Mode acknowledges events and passes only event callbacks to the worker', async () => {
  const events = [];
  const states = [];
  let socket;
  class FakeWebSocket {
    sent = [];
    constructor(url) { assert.match(url, /^wss:/); socket = this; }
    send(value) { this.sent.push(JSON.parse(value)); }
    close() { this.onclose?.(); }
  }
  const stop = startSlackSocketStream({ appToken: 'xapp-test',
    fetchImpl: async (_url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer xapp-test');
      return { ok: true, json: async () => ({ ok: true, url: 'wss://slack.test/socket' }) };
    },
    WebSocketImpl: FakeWebSocket,
    onEvent: event => { events.push(event); },
    onStatus: state => { states.push(state); },
  });
  await new Promise(resolve => setImmediate(resolve));
  socket.onopen();
  socket.onmessage({ data: JSON.stringify({ type: 'events_api', envelope_id: 'env-1',
    payload: { type: 'event_callback', event: { type: 'app_mention', ts: '123.456' } } }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(socket.sent, [{ envelope_id: 'env-1' }]);
  assert.equal(events[0].type, 'app_mention');
  assert.equal(states.at(-1).connected, true);
  stop();
});
