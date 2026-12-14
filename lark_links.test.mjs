import test from 'node:test';
import assert from 'node:assert/strict';
import { larkLinks } from './lark_links.mjs';

test('uses the Lark CLI message AppLink without losing its position', () => {
  const raw = 'https://applink.larksuite.com/client/chat/open?openChatId=oc_team&position=12';
  assert.deepEqual(larkLinks({ message_app_link: raw, message_position: 4 }, 'oc_team'),
    { messageUrl: raw });
});

test('keeps a Lark topic link instead of falling back to the group chat', () => {
  const raw = 'https://applink.larksuite.com/client/thread/open?open_chat_id=oc_team&open_thread_id=omt_topic&openchatid=oc_team&openthreadid=omt_topic&thread_position=11';
  assert.deepEqual(larkLinks({ message_app_link: raw, message_position: -3,
    thread_id: 'omt_topic' }, 'oc_team'), { messageUrl: raw });
  assert.equal(larkLinks({ thread_id: 'omt_topic' }, 'oc_team').messageUrl,
    'https://applink.larksuite.com/client/thread/open?open_chat_id=oc_team&open_thread_id=omt_topic&openchatid=oc_team&openthreadid=omt_topic');
});

test('falls back to a chat link only when no message position is available', () => {
  assert.deepEqual(larkLinks({ message_position: 12 }, 'oc_team'), {
    messageUrl: 'https://applink.larksuite.com/client/chat/open?openChatId=oc_team&position=12',
  });
  assert.deepEqual(larkLinks({}, 'oc_team'), {
    chatUrl: 'https://applink.larksuite.com/client/chat/open?openChatId=oc_team',
  });
});

test('rejects foreign links and links to a different chat', () => {
  assert.deepEqual(larkLinks({ message_app_link: 'https://evil.example/steal?openChatId=oc_team&position=1' }, 'oc_team'), {
    chatUrl: 'https://applink.larksuite.com/client/chat/open?openChatId=oc_team',
  });
  assert.deepEqual(larkLinks({ message_app_link: 'https://applink.larksuite.com/client/chat/open?openChatId=oc_other&position=1' }, 'oc_team'), {
    chatUrl: 'https://applink.larksuite.com/client/chat/open?openChatId=oc_team',
  });
});
