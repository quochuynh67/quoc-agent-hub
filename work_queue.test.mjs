import test from 'node:test';
import assert from 'node:assert/strict';
import { mentionsIdentity, isTaggedWork, filterTaggedWork, markActiveThread, isThreadFollowUp, filterWorkQueue } from './work_queue.mjs';

const ME = 'ou_me';
const BOT = 'ou_bot';

test('only a mention of the user or the assistant counts as tagged', () => {
  assert.equal(mentionsIdentity([{ id: ME }], { selfId: ME, botOpenId: BOT }), true);
  assert.equal(mentionsIdentity([{ id: BOT }], { selfId: ME, botOpenId: BOT }), true);
  assert.equal(mentionsIdentity([{ id: 'all' }], { selfId: ME, botOpenId: BOT }), false);
  assert.equal(mentionsIdentity([{ id: 'ou_other' }], { selfId: ME, botOpenId: BOT }), false);
  assert.equal(mentionsIdentity(undefined, { selfId: ME }), false);
});

test('work queue drops untagged messages even when they look like bugs', () => {
  const items = [
    { id: 'a', mentionsMe: true },
    { id: 'b', mentionsMe: false, isBug: true },
    { id: 'c', assistantMention: true },
    { id: 'd', botDirect: true },
    { id: 'e', selfTest: true, mentionsMe: true },
  ];
  assert.deepEqual(filterTaggedWork(items).map(item => item.id), ['a', 'c', 'd']);
  assert.equal(isTaggedWork({ mentionsMe: false, isBug: true }), false);
});

test('owner follow-up in an active thread is accepted only with a topic or pending choice', () => {
  const map = new Map();
  const base = { source: 'lark_personal', targetId: 'oc_1', threadId: 'om_t', id: 'om_2',
    selfId: 'ou_me', authorId: 'ou_me' };
  markActiveThread(map, { ...base, mentionsMe: true, id: 'om_1' });
  assert.equal(isThreadFollowUp({ ...base, text: 'Quoc gửi tài liệu chưa?' }, map), true);
  assert.equal(isThreadFollowUp({ ...base, text: 'ok, cảm ơn nhé' }, map), false);
  assert.equal(isThreadFollowUp({ ...base, text: '1' }, map, { pendingChoice: true }), true);
  assert.equal(isThreadFollowUp({ ...base, authorId: 'ou_other', text: 'Quoc ơi' }, map), false);
  assert.equal(isThreadFollowUp({ ...base, threadId: 'om_other', text: 'Quoc ơi' }, map), false);
  assert.equal(isThreadFollowUp({ ...base, text: 'Quoc ơi' }, map, { now: Date.now() + 3 * 60 * 60_000 }), false);
});

test('work queue keeps tagged items and marks accepted follow-ups', () => {
  const map = new Map();
  const base = { source: 'lark_personal', targetId: 'oc_1', threadId: 'om_t', selfId: 'ou_me', authorId: 'ou_me' };
  markActiveThread(map, { ...base, mentionsMe: true, id: 'om_1' });
  const kept = filterWorkQueue([
    { ...base, id: 'a', mentionsMe: true, text: 'x' },
    { ...base, id: 'b', text: 'Assistant tóm tắt giúp' },
    { ...base, id: 'c', text: 'chuyện khác' },
  ], map);
  assert.deepEqual(kept.map(item => item.id), ['a', 'b']);
  assert.equal(kept[1].threadFollowUp, true);
});
