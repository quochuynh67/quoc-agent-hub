import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAutomatedReply, replyKey, repliesAfterMessage,
  parseReplyDecision } from './auto_reply.mjs';

test('tags the Lark reporter and only explicitly mentioned relevant users', () => {
  const message = { source: 'lark_personal', id: 'om_bug', author: 'Minh <QA>',
    authorId: 'ou_reporter', selfId: 'ou_me', mentionedUsers: [
      { id: 'ou_me', name: 'Me' }, { id: 'ou_reviewer', name: 'Reviewer & QA' },
      { id: 'ou_reporter', name: 'Minh' },
    ] };
  const text = formatAutomatedReply(message, 'Đã kiểm tra và cần log Network.');
  assert.match(text, /^<at user_id="ou_reporter">Minh &lt;QA&gt;<\/at>/);
  assert.match(text, /CC: <at user_id="ou_reviewer">Reviewer &amp; QA<\/at>/);
  assert.doesNotMatch(text, /ou_me/);
  assert.equal(replyKey(message, 'analyze'), replyKey(message, 'analyze'));
  assert.notEqual(replyKey(message, 'analyze'), replyKey(message, 'solve'));
});

test('never auto replies to a self test or unknown reporter', () => {
  assert.throws(() => formatAutomatedReply({ source: 'lark_personal', selfTest: true }, 'Hi'), /tin nhắn thử/);
  assert.throws(() => formatAutomatedReply({ source: 'lark_personal' }, 'Hi'), /open_id/);
});

test('busy-thread decision defaults to silence unless material new reply is explicit', () => {
  const original = { id: 'om_start', time: '2026-12-05T10:00:00Z' };
  const thread = [original,
    { id: 'om_before', time: '2026-12-05T09:59:00Z' },
    { id: 'om_after', time: '2026-12-05T10:01:00Z' }];
  assert.deepEqual(repliesAfterMessage(thread, original).map(item => item.id),
    ['om_after']);
  assert.equal(parseReplyDecision('not json').send, false);
  assert.equal(parseReplyDecision('{"send":true,"reply":"New finding"}').send, false);
  assert.deepEqual(parseReplyDecision(
    '{"send":true,"reason":"Verified log","reply":"API returned 500."}'),
  { send: true, reason: 'Verified log', reply: 'API returned 500.' });
});
