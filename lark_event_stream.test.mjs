import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { startLarkEventStream } from './lark_event_stream.mjs';

test('Lark consumer waits for ready marker and ingests NDJSON once', async () => {
  const events = [];
  const states = [];
  let child;
  const stop = startLarkEventStream({ command: 'fake-lark', profile: 'work',
    spawnProcess: (_command, args) => {
      assert.deepEqual(args.slice(0, 2), ['--profile', 'work']);
      child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.stdin = new PassThrough();
      return child;
    },
    onEvent: event => events.push(event),
    onStatus: state => states.push(state),
  });
  child.stderr.write('[event] ready event_key=im.message.receive_v1\n');
  child.stdout.write('{"type":"im.message.receive_v1","message_id":"om_1"}\n');
  assert.equal(states.at(-1).connected, true);
  assert.equal(events[0].message_id, 'om_1');
  stop();
});
