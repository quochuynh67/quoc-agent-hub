import test from 'node:test';
import assert from 'node:assert/strict';
import { createPersonalLarkConnector, normalizePersonalMessage, readableLarkText,
  recordsFromCli } from './lark_personal.mjs';
import { relatedIssues } from '../bug_links.mjs';

test('retries a competing token refresh for read-only @me search', async () => {
  let searches = 0;
  const connector = createPersonalLarkConnector({ run: async (_command, args) => {
    if (args.includes('auth')) return JSON.stringify({ identities: { user: {
      status: 'ready', available: true, openId: 'ou_self',
      scope: 'search:message im:message.reactions:read' } } });
    if (args.includes('+messages-search')) {
      searches++;
      if (searches === 1) throw new Error('[lark-cli] uat-client: token already refreshed by another process');
    }
    return JSON.stringify({ ok: true, data: { messages: [] } });
  }, options: { profile: 'test' } });
  const result = await connector.listMessages({ forceSearch: true });
  assert.equal(searches, 2);
  assert.deepEqual(result.errors, []);
});

test('does not retry a write or a permission error', async () => {
  let calls = 0;
  const connector = createPersonalLarkConnector({ run: async (_command, args) => {
    if (args.includes('auth')) return JSON.stringify({ identities: { user: {
      status: 'ready', available: true, openId: 'ou_self',
      scope: 'search:message im:message.reactions:read' } } });
    calls++;
    throw new Error('missing required scope');
  }, options: { profile: 'test' } });
  const result = await connector.listMessages({ forceSearch: true });
  assert.equal(calls, 1);
  assert.match(result.errors[0], /missing required scope/);
});

test('searches documents only in the mentioned group', async () => {
  const calls = [];
  const run = async (_command, args) => {
    calls.push(args);
    if (args.includes('+search')) return JSON.stringify({ ok: true, data: {
      results: [{ title_highlighted: 'Version 2.10.9 - <h>Telegram</h>',
        result_meta: { url: 'https://example.larksuite.com/wiki/doc', doc_types: 'DOCX' } }],
      has_more: false } });
    return JSON.stringify({ ok: true, data: { messages: [] } });
  };
  const connector = createPersonalLarkConnector({ run,
    options: { botOpenId: 'ou_bot' } });
  connector.ingestEvent({ type: 'im.message.receive_v1', message_id: 'om_1',
    chat_id: 'oc_group', chat_type: 'group', sender_id: 'ou_asker',
    sender_type: 'user', content: 'tìm tài liệu 2.10.9',
    mentions: [{ id: 'ou_bot', name: 'AI Assistant' }],
    create_time: String(Date.now()) });
  const result = await connector.findGroupDocuments('oc_group', '2.10.9');
  assert.equal(result.documents[0].title, 'Version 2.10.9 - Telegram');
  assert(calls.at(-1).includes('--chat-ids'));
  assert(calls.at(-1).includes('oc_group'));
  await assert.rejects(connector.findGroupDocuments('oc_other', '2.10.9'));
});

test('acknowledges a mentioned message with a bot reaction on the original message', async () => {
  const calls = [];
  const connector = createPersonalLarkConnector({
    run: async (_command, args) => {
      calls.push(args);
      return JSON.stringify({ ok: true, data: {} });
    }, options: { botOpenId: 'ou_bot' },
  });
  connector.ingestEvent({ type: 'im.message.receive_v1', message_id: 'om_request',
    chat_id: 'oc_group', chat_type: 'group', sender_id: 'ou_asker',
    sender_type: 'user', content: 'tóm tắt tài liệu',
    mentions: [{ id: 'ou_bot', name: 'AI Assistant' }],
    create_time: String(Date.now()) });
  await connector.reactToMessage({ targetId: 'oc_group', messageId: 'om_request' });
  assert.deepEqual(calls.at(-1).slice(0, 5), ['im', 'reactions', 'create', '--as', 'bot']);
  assert.match(calls.at(-1).join(' '), /THUMBSUP/);
  await assert.rejects(connector.reactToMessage({ targetId: 'oc_other', messageId: 'om_request' }));
});

test('turns HTML-formatted Lark reports into readable paragraphs without changing plain code', () => {
  const raw = '<p>GuestAlpha01 is not a pre-chat bug.</p><p>IP 43.1.96.93 &amp; SQL injection.</p><p>Suggest:</p><p>Block the IP now</p>';
  assert.equal(readableLarkText(raw),
    'GuestAlpha01 is not a pre-chat bug.\nIP 43.1.96.93 & SQL injection.\nSuggest:\nBlock the IP now');
  assert.equal(readableLarkText('Use <T> in the source code'),
    'Use <T> in the source code');
  const item = normalizePersonalMessage({ message_id: 'om_html', chat_id: 'oc_team',
    content: JSON.stringify({ text: raw }), sender: { name: 'Reporter' },
    create_time: '1796380000000' });
  assert.equal(item.text, readableLarkText(raw));
});

test('normalizes personal Lark mentions and links only evidenced issues', () => {
  const raw = { message_id: 'om_1', chat_id: 'oc_1', chat_name: 'Dev team',
    content: { text: 'Bạn xem bug #42 đăng nhập bị timeout nhé' },
    message_app_link: 'https://applink.larksuite.com/client/chat/open?openChatId=oc_1&position=7',
    sender: { name: 'Minh' }, create_time: '1796380000000' };
  const item = normalizePersonalMessage(raw, true, 'ou_self');
  assert.equal(item.mentionsMe, true);
  assert.equal(item.isBug, true);
  assert.equal(item.targetName, 'Dev team');
  assert.equal(item.messageUrl, raw.message_app_link);
  assert.deepEqual(relatedIssues(item, [
    { repo: 'app', number: 42, title: 'Login timeout' },
    { repo: 'app', number: 99, title: 'Media export crash' },
  ]).map(match => match.number), [42]);
});

test('does not treat messages sent by the user as work assigned by others', () => {
  const raw = { message_id: 'om_self', chat_id: 'oc_1', content: 'check bug #42',
    sender: { id: 'ou_self', name: 'Me' }, create_time: '1796380000000' };
  assert.equal(normalizePersonalMessage(raw, true, 'ou_self'), null);
});

test('accepts owner messages to the bot in private chat or when explicitly mentioned in a group', async () => {
  const calls = [];
  const run = async (_command, args) => {
    calls.push(args);
    if (args.includes('auth')) return JSON.stringify({ identities: {
      user: { status: 'ready', available: true, openId: 'ou_self' },
      bot: { status: 'ready', available: true },
    } });
    return JSON.stringify({ ok: true, data: { messages: [] } });
  };
  const connector = createPersonalLarkConnector({ run,
    options: { botOpenId: 'ou_bot', botDirectChatId: 'oc_direct' } });
  await connector.status();
  const event = { type: 'im.message.receive_v1', message_id: 'om_direct',
    chat_id: 'oc_direct', chat_type: 'p2p', sender_id: 'ou_self',
    sender_type: 'user', content: 'Giải thích dự án',
    create_time: String(Date.now()) };
  const direct = connector.ingestEvent(event);
  assert.equal(direct?.botDirect, true);
  assert.equal(direct?.selfTest, undefined);
  assert.equal(connector.ingestEvent({ ...event, message_id: 'om_group',
    chat_type: 'group' }), null);
  const group = connector.ingestEvent({ ...event, message_id: 'om_group_mention',
    chat_type: 'group', content: '@Quoc Huynh\'s AI Assistant Kane là ai?',
    mentions: [{ id: 'ou_bot', name: 'Quoc Huynh\'s AI Assistant' }] });
  assert.equal(group?.assistantMention, true);
  assert.equal(group?.authorId, 'ou_self');
  assert.deepEqual((await connector.getThread('oc_direct', 'om_direct'))
    .map(item => item.text), ['Giải thích dự án']);
  assert(calls.at(-1).includes('+chat-messages-list'));
  await connector.sendMessage({ targetId: 'oc_direct', replyTo: 'om_direct',
    text: 'Dự án này là...', sendAs: 'bot' });
  assert(calls.at(-1).includes('+messages-reply'));
  assert.equal(calls.at(-1).includes('--reply-in-thread'), false);
});

test('enriches a mentioned group message with the verified sender name before analysis', async () => {
  const run = async (_command, args) => {
    if (args.includes('status')) return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_owner' }, bot: { status: 'ready' } } });
    return JSON.stringify({ ok: true, data: { messages: [{
      message_id: 'om_question', chat_id: 'oc_team', chat_name: 'Team',
      content: '@AI Assistant Kane là ai vậy?',
      sender: { id: 'ou_member', name: 'Minh' },
      mentions: [{ id: 'ou_bot', name: 'AI Assistant' }],
      create_time: '1796380000000',
    }] } });
  };
  const connector = createPersonalLarkConnector({ run, options: { botOpenId: 'ou_bot' } });
  await connector.status();
  const item = connector.ingestEvent({ type: 'im.message.receive_v1',
    message_id: 'om_question', chat_id: 'oc_team', chat_type: 'group',
    sender_id: 'ou_member', sender_type: 'user',
    content: '@AI Assistant Kane là ai vậy?', create_time: '1796380000000',
    mentions: [{ id: 'ou_bot', name: 'AI Assistant' }] });
  assert.equal(item.assistantMention, true);
  await connector.enrichEventMessage(item);
  assert.equal(item.author, 'Minh');
  assert.equal(item.targetName, 'Team');
});

test('shows self mentions separately as connection tests', async () => {
  const run = async (_command, args) => args[0] === 'auth'
    ? JSON.stringify({ identities: { user: { status: 'ready', openId: 'ou_self' } } })
    : JSON.stringify({ ok: true, data: { messages: [{ message_id: 'om_self', chat_id: 'oc_1',
      content: 'bug #42', sender: { id: 'ou_self', sender_type: 'user', name: 'Me' },
      mentions: [{ id: 'ou_self' }], create_time: '1796380000000' }] } });
  const connector = createPersonalLarkConnector({ run, options: { bugKeywords: ['bug'] } });
  const result = await connector.listMessages();
  assert.equal(result.items.length, 0);
  assert.equal(result.testItems.length, 1);
  assert.equal(result.testItems[0].selfTest, true);
  assert.equal(result.diagnostics.selfMessages, 1);
  assert.deepEqual((await connector.getThread('oc_1', 'om_self')).map(item => item.text), ['bug #42']);
});

test('includes app messages only when they explicitly tag the owner', async () => {
  const run = async (_command, args) => args[0] === 'auth'
    ? JSON.stringify({ identities: { user: { status: 'ready', openId: 'ou_self' } } })
    : JSON.stringify({ ok: true, data: { messages: [{ message_id: 'om_app', chat_id: 'oc_1',
      content: 'App setup', sender: { id: 'ou_app', sender_type: 'app', name: 'Platform' },
      mentions: [{ id: 'ou_self' }], create_time: '1796380000000' }] } });
  const connector = createPersonalLarkConnector({ run });
  assert.equal((await connector.listMessages()).items.length, 1);
  assert.equal((await connector.listMessages()).diagnostics.appMessages, 1);
});

test('connector searches mentions and bug words as personal identity, deduplicates, and keeps thread context', async () => {
  const calls = [];
  const message = { message_id: 'om_1', chat_id: 'oc_1', chat_name: 'Dev team',
    content: 'lỗi #42', sender: { id: 'ou_other', name: 'Minh' },
    mentions: [{ id: 'ou_self' }], create_time: '1796380000000' };
  const run = async (_command, args) => {
    calls.push(args);
    if (args[0] === 'auth') return JSON.stringify({ identities: { user: { status: 'ready', available: true, openId: 'ou_self' } } });
    if (args.includes('+messages-search')) return JSON.stringify({ ok: true, data: { messages: [message] } });
    if (args.includes('+messages-mget')) return JSON.stringify({ ok: true, data: { messages: [message] } });
    return JSON.stringify({ ok: true, data: { messages: [] } });
  };
  const connector = createPersonalLarkConnector({ run, options: { bugKeywords: ['lỗi'] } });
  const result = await connector.listMessages();
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].mentionsMe, true);
  assert.equal(connector.listTargets()[0].canSend, false);
  // Chỉ tìm tin được tag (@me); không quét theo từ khóa nữa.
  assert.equal(calls.filter(args => args.includes('+messages-search')).length, 1);
  assert(calls.every(args => !args.includes('--as') || args.includes('user')));
  assert.deepEqual((await connector.getThread('oc_1', 'om_1')).map(item => item.text), ['lỗi #42']);
  await assert.rejects(connector.sendMessage({}), /quyền gửi/);
});

test('searches owner and Assistant mentions, deduplicates and excludes @all', async () => {
  const calls = [];
  const raw = (id, mentions) => ({ message_id: id, chat_id: 'oc_team',
    content: 'Please investigate', sender: { id: 'ou_reporter', name: 'Reporter' },
    mentions, create_time: '1796380000000' });
  const connector = createPersonalLarkConnector({ run: async (_command, args) => {
    if (args[0] === 'auth') return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self',
    } } });
    calls.push(args);
    return JSON.stringify({ ok: true, data: { messages: args.includes('--is-at-me')
      ? [raw('om_both', [{ id: 'ou_self' }, { id: 'ou_bot' }])]
      : [raw('om_both', [{ id: 'ou_self' }, { id: 'ou_bot' }]),
        raw('om_bot', [{ id: 'ou_bot' }]), raw('om_all', [{ id: 'all' }])] } });
  }, options: { botOpenId: 'ou_bot' } });
  const result = await connector.listMessages();
  assert.deepEqual(result.items.map(item => item.id).sort(), ['om_bot', 'om_both']);
  assert(result.items.every(item => item.assistantMention));
  assert(calls.some(args => args.includes('--at-chatter-ids') && args.includes('ou_bot')));
});

test('matches the Assistant app ID returned by Lark auth status', async () => {
  const connector = createPersonalLarkConnector({ run: async (_command, args) => {
    if (args[0] === 'auth') return JSON.stringify({ appId: 'cli_assistant',
      identities: { user: { status: 'ready', openId: 'ou_self' } } });
    return JSON.stringify({ ok: true, data: { messages: args.includes('--is-at-me') ? [] : [
      { message_id: 'om_app_tag', chat_id: 'oc_team', content: 'Help',
        sender: { id: 'ou_reporter' }, mentions: [{ id: 'cli_assistant', name: 'AI Assistant' }],
        create_time: '1796380000000' },
    ] } });
  }, options: { botOpenId: 'ou_bot' } });
  const result = await connector.listMessages();
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].assistantMention, true);
  assert.equal(result.items[0].mentionsMe, true);
});

test('quota errors pause repeated searches and prevent replies without fresh thread context', async () => {
  let searches = 0;
  const message = { message_id: 'om_1', chat_id: 'oc_1', content: 'bug login',
    sender: { id: 'ou_other', name: 'Minh' }, mentions: [{ id: 'ou_self' }],
    create_time: '1796380000000' };
  let quota = false;
  const run = async (_command, args) => {
    if (args[0] === 'auth') return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' } } });
    if (args.includes('+messages-search')) {
      searches++;
      if (quota) throw new Error('{"code":99991403,"message":"This month\'s API call quota has been exceeded"}');
      return JSON.stringify({ ok: true, data: { messages: [message] } });
    }
    if (args.includes('+threads-messages-list')) throw new Error('Thread API unavailable');
    return JSON.stringify({ ok: true, data: {} });
  };
  const connector = createPersonalLarkConnector({ run, options: { bugKeywords: ['bug'] } });
  await connector.listMessages();
  await assert.rejects(connector.getThread('oc_1', 'om_1'), /Không đọc được thread Lark mới nhất/);
  quota = true;
  const first = await connector.listMessages();
  assert.equal(first.errors.length, 1);
  assert.match(first.errors[0], /99991403/);
  const count = searches;
  await connector.listMessages();
  assert.equal(searches, count);
});

test('replies to a discovered Lark message as the authorized user only with send scopes', async () => {
  const calls = [];
  const message = { message_id: 'om_bug', chat_id: 'oc_team', content: 'bug login',
    sender: { id: 'ou_reporter', name: 'Reporter' }, mentions: [{ id: 'ou_self' }],
    create_time: '1796380000000' };
  const run = async (_command, args) => {
    calls.push(args);
    if (args[0] === 'auth') return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self',
      scope: 'search:message im:message.reactions:read im:message:readonly im:message.send_as_user im:message',
    } } });
    if (args.includes('+messages-search')) return JSON.stringify({ ok: true, data: { messages: [message] } });
    return JSON.stringify({ ok: true, data: { message_id: 'om_reply' } });
  };
  const connector = createPersonalLarkConnector({ run, options: { bugKeywords: [] } });
  await connector.listMessages();
  assert.equal(connector.listTargets()[0].canSend, true);
  await assert.rejects(connector.sendMessage({ targetId: 'oc_team', replyTo: 'om_other', text: 'Hello' }), /không thuộc/);
  await connector.sendMessage({ targetId: 'oc_team', replyTo: 'om_bug', text: 'Đã nhận lỗi' });
  const sent = calls.at(-1);
  assert(sent.includes('+messages-reply'));
  assert(sent.includes('--reply-in-thread'));
  assert.deepEqual(sent.slice(sent.indexOf('--as'), sent.indexOf('--as') + 2), ['--as', 'user']);
});

test('replies as bot only when bot identity is ready and never falls back to user', async () => {
  const calls = [];
  let botReady = true;
  const run = async (_command, args) => {
    calls.push(args);
    if (args.includes('auth')) return JSON.stringify({ identities: {
      user: { status: 'ready', openId: 'ou_self' },
      bot: { status: botReady ? 'ready' : 'unavailable' },
    } });
    if (args.includes('+messages-search')) return JSON.stringify({ ok: true, data: {
      messages: [{ message_id: 'om_bug', chat_id: 'oc_team', content: 'bug',
        sender: { id: 'ou_reporter' }, mentions: [{ id: 'ou_self' }],
        create_time: '1796380000000' }],
    } });
    return JSON.stringify({ ok: true, data: { message_id: 'om_reply' } });
  };
  const connector = createPersonalLarkConnector({ run, options: { bugKeywords: ['bug'] } });
  await connector.listMessages();
  await connector.sendMessage({ targetId: 'oc_team', replyTo: 'om_bug',
    text: 'Đã kiểm tra', sendAs: 'bot' });
  assert.deepEqual(calls.at(-1).slice(2, 6), ['--as', 'bot', '--message-id', 'om_bug']);
  await connector.sendMessage({ targetId: 'oc_team', replyTo: 'om_bug',
    text: '**Đã kiểm tra**', sendAs: 'bot', format: 'markdown' });
  assert(calls.at(-1).includes('--markdown'));
  assert(!calls.at(-1).includes('--text'));
  botReady = false;
  await connector.status();
  const count = calls.length;
  await assert.rejects(connector.sendMessage({ targetId: 'oc_team', replyTo: 'om_bug',
    text: 'Không gửi', sendAs: 'bot' }), /bot chưa sẵn sàng/);
  assert(calls.slice(count).every(args => !args.includes('+messages-reply')));
});

test('ingests bot-visible events without another message search during cache window', async () => {
  let searches = 0;
  const calls = [];
  const run = async (_command, args) => {
    calls.push(args);
    if (args.includes('auth')) return JSON.stringify({ identities: {
      user: { status: 'ready', openId: 'ou_self',
        scope: 'search:message im:message.reactions:read' },
      bot: { status: 'ready' },
    } });
    if (args.includes('+messages-search')) searches++;
    if (args.includes('+messages-mget')) return JSON.stringify({ ok: true, data: { messages: [{
      message_id: 'om_live', chat_id: 'oc_team', content: 'bug đăng nhập',
      sender: { id: 'ou_other' }, create_time: '1796380000000',
    }] } });
    return JSON.stringify({ ok: true, data: { messages: [] } });
  };
  const connector = createPersonalLarkConnector({ run, options: {
    eventsEnabled: true, searchIntervalMinutes: 30, bugKeywords: ['bug'],
  } });
  await connector.listMessages();
  assert.equal(searches, 1);
  connector.setEventConnected(true);
  const pushed = connector.ingestEvent({ type: 'im.message.receive_v1',
    message_id: 'om_live', chat_id: 'oc_team', sender_id: 'ou_other',
    sender_type: 'user', content: 'bug đăng nhập', create_time: '1796380000000',
    mentions: [{ id: 'ou_self', name: 'Me' }] });
  assert.equal(pushed.mentionsMe, true);
  const result = await connector.listMessages();
  assert.equal(result.items[0].id, 'om_live');
  assert.equal(searches, 1);
  // The stream's message is stored as a discovered target for thread reads.
  assert.deepEqual((await connector.getThread('oc_team', 'om_live')).map(item => item.id), ['om_live']);
  assert(calls.at(-1).includes('user'));
  assert.equal(connector.ingestEvent({ type: 'im.message.receive_v1',
    message_id: 'om_bot', chat_id: 'oc_team', sender_type: 'bot' }), null);
  assert.equal(connector.ingestEvent({ type: 'im.message.receive_v1',
    message_id: 'om_dm', chat_id: 'oc_dm', chat_type: 'p2p',
    sender_id: 'ou_customer', sender_type: 'user', content: 'Cho hỏi dự án này?',
    create_time: '1796380001000' }).mentionsMe, false);
});

test('downloads only image keys from the selected Lark message for analysis', async () => {
  const calls = [];
  const message = { message_id: 'om_bug', chat_id: 'oc_team',
    content: '[Image](img_v3_example) loading mãi',
    sender: { id: 'ou_self', name: 'Me' }, mentions: [{ id: 'ou_self' }],
    create_time: '1796380000000' };
  const run = async (_command, args) => {
    calls.push(args);
    if (args[0] === 'auth') return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self',
    } } });
    if (args.includes('+messages-search')) return JSON.stringify({ ok: true, data: { messages: [message] } });
    if (args.includes('+messages-resources-download')) return JSON.stringify({ ok: true,
      data: { saved_path: args[args.indexOf('--output') + 1] } });
    return JSON.stringify({ ok: true, data: { messages: [] } });
  };
  const connector = createPersonalLarkConnector({ run, options: { bugKeywords: ['loading'] } });
  await connector.listMessages();
  assert.deepEqual(await connector.downloadImages('om_bug', '/tmp/agent-hub-test'),
    ['/tmp/agent-hub-test/lark-image-1.png']);
  const download = calls.find(args => args.includes('+messages-resources-download'));
  assert.deepEqual(download.slice(download.indexOf('--message-id'), download.indexOf('--message-id') + 2),
    ['--message-id', 'om_bug']);
  assert.deepEqual(download.slice(download.indexOf('--file-key'), download.indexOf('--file-key') + 2),
    ['--file-key', 'img_v3_example']);
  await assert.rejects(connector.downloadImages('om_other', '/tmp/agent-hub-test'), /chưa được tải/);
  await assert.rejects(connector.downloadImages('om_bug', '/tmp/agent-hub-test', 'oc_other'),
    /Sai chat/);
});

test('recovers screenshot keys from a rich Lark message before analysis', async () => {
  const calls = [];
  const raw = { message_id: 'om_rich', chat_id: 'oc_bug',
    content: 'Điều tra bug này thử [Image][Image] bug',
    sender: { id: 'ou_reporter', name: 'Reporter' }, mentions: [{ id: 'ou_self' }],
    create_time: '1796380000000' };
  const run = async (_command, args) => {
    calls.push(args);
    if (args[0] === 'auth') return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' } } });
    if (args.includes('+messages-search')) return JSON.stringify({ ok: true,
      data: { messages: [raw] } });
    if (args.includes('+messages-mget')) return JSON.stringify({ ok: true,
      data: { messages: [{ ...raw, content: 'bug\n![Image](img_v3_one)\n![Image](img_v3_two)' }] } });
    if (args.includes('+messages-resources-download')) return JSON.stringify({ ok: true,
      data: { saved_path: args[args.indexOf('--output') + 1] } });
    return JSON.stringify({ ok: true, data: { messages: [] } });
  };
  const connector = createPersonalLarkConnector({ run, options: { bugKeywords: ['bug'] } });
  await connector.listMessages();
  assert.deepEqual(await connector.downloadImages('om_rich', '/tmp/agent-hub-test'),
    ['/tmp/agent-hub-test/lark-image-1.png', '/tmp/agent-hub-test/lark-image-2.png']);
  assert.equal(calls.filter(args => args.includes('+messages-resources-download')).length, 2);
});

test('resolves a known message to its Lark topic link on demand', async () => {
  const run = async (_command, args) => {
    if (args.includes('+messages-mget')) return JSON.stringify({ ok: true,
      data: { messages: [{ message_id: 'om_report', chat_id: 'oc_team',
        thread_id: 'omt_topic', message_position: -3,
        message_app_link: 'https://applink.larksuite.com/client/thread/open?open_chat_id=oc_team&open_thread_id=omt_topic&openchatid=oc_team&openthreadid=omt_topic&thread_position=11' }] } });
    return JSON.stringify({ ok: true });
  };
  const connector = createPersonalLarkConnector({ run });
  const result = await connector.getMessageLink('oc_team', 'om_report');
  assert.match(result.messageUrl, /\/client\/thread\/open/);
  await assert.rejects(connector.getMessageLink('oc_other', 'om_report'), /Không tìm thấy/);
});

test('reads a group message without a Lark thread ID through mget', async () => {
  const calls = [];
  const raw = { message_id: 'om_group', chat_id: 'oc_group',
    content: 'Please check bug cid=4364', sender: { id: 'ou_reporter' },
    mentions: [{ id: 'ou_self' }],
    create_time: '1796380000000' };
  const run = async (_command, args) => {
    calls.push(args);
    if (args[0] === 'auth') return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' } } });
    if (args.includes('+messages-search')) return JSON.stringify({ ok: true,
      data: { messages: [raw] } });
    if (args.includes('+messages-mget')) return JSON.stringify({ ok: true,
      data: { messages: [{ ...raw, thread_replies: [{
        message_id: 'om_reply', chat_id: 'oc_group', content: 'Investigating',
        sender: { id: 'ou_other' }, create_time: '1796380001000',
      }] }] } });
    throw new Error('Unexpected CLI command');
  };
  const connector = createPersonalLarkConnector({ run, options: { bugKeywords: ['bug'] } });
  await connector.listMessages();
  const items = await connector.getThread('oc_group', 'om_group');
  assert.deepEqual(items.map(item => item.id), ['om_group', 'om_reply']);
  assert(calls.some(args => args.includes('+messages-mget')));
  assert(!calls.some(args => args.includes('+threads-messages-list')));
});

test('direct message resolves a distinct contact, reads prior chat, and sends as user', async () => {
  const calls = [];
  const run = async (_command, args) => {
    calls.push(args);
    if (args.includes('status')) return JSON.stringify({ appId: 'cli_test',
      identities: { user: { status: 'ready', openId: 'ou_self',
        scope: 'im:message.send_as_user im:message search:message im:message.reactions:read' } } });
    if (args.includes('+search-user')) return JSON.stringify({ ok: true, data: { users: [
      { open_id: 'ou_self', name: 'Huỳnh Quốc' },
      { open_id: 'ou_recipient', name: 'Quốc Huỳnh', p2p_chat_id: 'oc_private' },
    ] } });
    if (args.includes('+chat-messages-list')) return JSON.stringify({ ok: true,
      data: { messages: [{ message_id: 'om_1', chat_id: 'oc_private',
        content: 'Mình thích bản tóm tắt ngắn', sender: { id: 'ou_recipient' } }] } });
    return JSON.stringify({ ok: true, data: { message_id: 'om_sent' } });
  };
  const connector = createPersonalLarkConnector({ run });
  await assert.rejects(connector.sendDirect({ recipientId: 'ou_recipient', markdown: 'hi' }),
    /chưa được xác minh/);
  const people = await connector.findPeople('Quốc Huỳnh');
  assert.deepEqual(people.map(item => item.id), ['ou_recipient']);
  const context = await connector.directContext('ou_recipient');
  assert.equal(context.messages[0].text, 'Mình thích bản tóm tắt ngắn');
  await connector.sendDirect({ recipientId: 'ou_recipient', markdown: 'Chào bạn\n\n# Tài liệu',
    idempotencyKey: 'draft-1' });
  const sent = calls.at(-1);
  assert(sent.includes('--user-id') && sent.includes('ou_recipient'));
  assert(sent.includes('--as') && sent.includes('user'));
  assert(sent.includes('--markdown'));
});

test('direct lookup falls back to existing private chats when directory scope is missing', async () => {
  const run = async (_command, args) => {
    if (args.includes('status')) return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' } } });
    if (args.includes('+search-user')) throw new Error('missing required scope(s): contact:user:search');
    return JSON.stringify({ ok: true, data: { chats: [
      { chat_mode: 'p2p', p2p_target_type: 'user', p2p_target_id: 'ou_other',
        chat_id: 'oc_private', name: 'Quốc Huỳnh' },
      { chat_mode: 'p2p', p2p_target_type: 'user', p2p_target_id: 'ou_self',
        chat_id: 'oc_self', name: 'Huỳnh Quốc' },
    ] } });
  };
  const connector = createPersonalLarkConnector({ run });
  assert.deepEqual((await connector.findPeople('Quốc Huỳnh')).map(item => item.id),
    ['ou_other']);
});

test('assistant directory falls back to recent chats and document search keeps Lark links', async () => {
  const run = async (_command, args) => {
    if (args.includes('status')) return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' } } });
    if (args.includes('+search-user')) throw new Error('missing required scope(s): contact:user:search');
    if (args.includes('+chat-list')) return JSON.stringify({ ok: true, data: { chats: [
      { chat_mode: 'p2p', p2p_target_type: 'user', p2p_target_id: 'ou_colleague',
        chat_id: 'oc_colleague', name: 'Quốc Huỳnh' },
    ] } });
    if (args.includes('+search')) return JSON.stringify({ ok: true, data: { results: [
      { title: 'Release 2.10.9', url: 'https://example.larksuite.com/wiki/abc',
        doc_type: 'WIKI' },
    ] } });
    return JSON.stringify({ ok: true, data: {} });
  };
  const connector = createPersonalLarkConnector({ run });
  const contacts = await connector.listCompanyContacts();
  assert.equal(contacts.recentOnly, true);
  assert.deepEqual(contacts.people.map(person => person.name), ['Quốc Huỳnh']);
  assert.deepEqual(await connector.findDocuments('2.10.9'), [{
    title: 'Release 2.10.9', url: 'https://example.larksuite.com/wiki/abc',
    type: 'WIKI',
  }]);
});

test('directory results remain selectable for a direct message', async () => {
  const run = async (_command, args) => {
    if (args.includes('status')) return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' } } });
    if (args.includes('+search-user')) return JSON.stringify({ ok: true, data: { users: [
      { open_id: 'ou_colleague', localized_name: 'Hana', p2p_chat_id: 'oc_hana' },
    ] } });
    if (args.includes('+chat-messages-list')) return JSON.stringify({ ok: true, data: { items: [] } });
    return JSON.stringify({ ok: true, data: {} });
  };
  const connector = createPersonalLarkConnector({ run });
  const contacts = await connector.listCompanyContacts();
  assert.equal(contacts.people[0].name, 'Hana');
  const context = await connector.directContext('ou_colleague');
  assert.equal(context.person.name, 'Hana');
});

test('finds an existing private chat when directory search omits its chat ID', async () => {
  const calls = [];
  const run = async (_command, args) => {
    calls.push(args);
    if (args.includes('status')) return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' } } });
    if (args.includes('+search-user')) return JSON.stringify({ ok: true,
      data: { users: [{ open_id: 'ou_kane', name: 'Kane Nguyen' }] } });
    if (args.includes('+chat-list')) return JSON.stringify({ ok: true,
      data: { chats: [{ chat_mode: 'p2p', p2p_target_type: 'user',
        p2p_target_id: 'ou_kane', chat_id: 'oc_kane' }] } });
    if (args.includes('+chat-messages-list')) return JSON.stringify({ ok: true,
      data: { messages: [{ message_id: 'om_1', chat_id: 'oc_kane',
        content: 'Bản 2.10.9 cần test', sender: { id: 'ou_kane' } }] } });
    return JSON.stringify({ ok: true, data: {} });
  };
  const connector = createPersonalLarkConnector({ run });
  await connector.findPeople('Kane');
  const context = await connector.directContext('ou_kane');
  assert.equal(context.messages[0].text, 'Bản 2.10.9 cần test');
  assert(calls.some(args => args.includes('+chat-list')));
});

test('bot chat fallback reads only owner messages when event stream is unavailable', async () => {
  const run = async (_command, args) => {
    if (args.includes('status')) return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' }, bot: { status: 'ready' } } });
    if (args.includes('+chat-messages-list')) return JSON.stringify({ ok: true,
      data: { messages: [
        { message_id: 'om_bot', chat_id: 'oc_assistant', content: 'old reply',
          create_time: '2026-12-09 14:40', sender: { id: 'cli_app', sender_type: 'app' },
          reply_to: 'om_owner' },
        { message_id: 'om_owner', chat_id: 'oc_assistant', content: 'Kane là ai?',
          create_time: '2026-12-09 14:39', sender: { id: 'ou_self', sender_type: 'user' } },
      ] } });
    return JSON.stringify({ ok: true, data: {} });
  };
  const connector = createPersonalLarkConnector({ run });
  const result = await connector.recentBotDirect('oc_assistant');
  assert.deepEqual(result.items.map(item => item.id), ['om_owner']);
  assert.equal(result.items[0].botDirect, true);
  assert.equal(result.items[0].selfId, 'ou_self');
  assert.equal(result.replies.has('om_owner'), true);
});

test('bot chat fallback uses owner identity when bot message list is rate limited', async () => {
  const identities = [];
  const run = async (_command, args) => {
    if (args.includes('status')) return JSON.stringify({ identities: { user: {
      status: 'ready', openId: 'ou_self' }, bot: { status: 'ready' } } });
    if (args.includes('+chat-messages-list')) {
      identities.push(args[args.indexOf('--as') + 1]);
      if (identities.at(-1) === 'bot') throw new Error('TAT endpoint rate limited (HTTP 429)');
      return JSON.stringify({ ok: true, data: { messages: [
        { message_id: 'om_owner', chat_id: 'oc_assistant', content: 'tóm tắt và gửi tài liệu này cho Maris',
          create_time: '2026-12-09 15:21', sender: { id: 'ou_self', sender_type: 'user' } },
      ] } });
    }
    return JSON.stringify({ ok: true, data: {} });
  };
  const connector = createPersonalLarkConnector({ run });
  const result = await connector.recentBotDirect('oc_assistant');
  assert.deepEqual(identities, ['bot', 'user']);
  assert.deepEqual(result.items.map(item => item.id), ['om_owner']);
});

test('reads a document shared with the assistant using bot identity', async () => {
  const calls = [];
  const run = async (_command, args) => {
    calls.push(args);
    return JSON.stringify({ ok: true, data: { document: {
      content: '# Version 2.10.9\n\nUpdate notes',
    } } });
  };
  const connector = createPersonalLarkConnector({ run });
  const result = await connector.readSharedDocument('https://example.larksuite.com/wiki/abc');
  assert.match(result.content, /Update notes/);
  assert(calls[0].includes('--as') && calls[0].includes('bot'));
  assert(calls[0].includes('+fetch'));
});

test('reports when a new send token lacks inbox read scopes', async () => {
  const run = async () => JSON.stringify({ identities: { user: {
    status: 'ready', userName: 'Huỳnh Quốc',
    scope: 'im:message.send_as_user im:message',
  } } });
  const connector = createPersonalLarkConnector({ run });
  assert.equal((await connector.status()).canRead, false);
  assert.match((await connector.listMessages()).errors[0], /thiếu quyền/);
});

test('selects a named Lark profile without changing the global CLI profile', async () => {
  const calls = [];
  const run = async (_command, args) => {
    calls.push(args);
    return JSON.stringify({ identities: { user: { status: 'ready', userName: 'Huỳnh Quốc' } } });
  };
  const connector = createPersonalLarkConnector({ run, options: { profile: 'huynh-quoc' } });
  await connector.status();
  assert.deepEqual(calls[0].slice(0, 3), ['--profile', 'huynh-quoc', 'auth']);
});

test('recognizes nested CLI message envelopes', () => {
  assert.equal(recordsFromCli({ ok: true, data: { items: [{ message_id: 'om_x' }] } }).length, 1);
});

test('resolves only one exact quoted Lark message before allowing a thread reply', async () => {
  const calls = [];
  const raw = { message_id: 'om_report', chat_id: 'oc_support', chat_name: 'Support',
    content: { text: 'Khách báo màn hình đăng nhập bị trắng sau khi refresh' },
    sender: { id: 'ou_reporter', name: 'Reporter' }, create_time: '1796380000000' };
  const run = async (_command, args) => {
    calls.push(args);
    if (args.includes('auth')) return JSON.stringify({ identities: {
      user: { status: 'ready', available: true, openId: 'ou_self',
        scope: 'im:message.send_as_user im:message search:message im:message.reactions:read' },
    } });
    if (args.includes('+messages-search')) return JSON.stringify({ ok: true,
      data: { messages: [raw] } });
    return JSON.stringify({ ok: true, data: { messages: [raw] } });
  };
  const connector = createPersonalLarkConnector({ run });
  const found = await connector.sharedMessageByQuote('màn hình đăng nhập bị trắng');
  assert.equal(found.id, 'om_report');
  assert.equal(found.targetId, 'oc_support');
  await connector.sendMessage({ targetId: found.targetId, replyTo: found.id,
    text: 'Đã kiểm tra', sendAs: 'user' });
  assert(calls.at(-1).includes('--reply-in-thread'));
  await assert.rejects(connector.sharedMessageFromLink(
    'https://applink.larksuite.com/client/message/link/open?token=opaque'),
  /chưa cung cấp API giải mã token/);
});


test('thread share links resolve the original group message, not the first reply', async () => {
  const calls = [];
  const root = { message_id: 'om_root', chat_id: 'oc_support', chat_name: 'Support',
    thread_id: 'omt_thread', thread_message_position: '-1',
    content: 'Khách báo WellyTalk không mở được',
    sender: { id: 'ou_reporter', name: 'Reporter' }, create_time: '1796380000000' };
  const reply = { message_id: 'om_reply', chat_id: 'oc_support',
    thread_id: 'omt_thread', thread_message_position: '0', content: '[Image: img_1]',
    sender: { id: 'ou_reply', name: 'Reply' }, create_time: '1796380300000' };
  const run = async (_command, args) => {
    calls.push(args);
    if (args.includes('auth')) return JSON.stringify({ identities: {
      user: { status: 'ready', available: true, openId: 'ou_self',
        scope: 'im:message.send_as_user im:message search:message im:message.reactions:read' },
    } });
    if (args.includes('+threads-messages-list')) return JSON.stringify({ ok: true,
      data: { messages: [reply] } });
    if (args.includes('+chat-messages-list')) return JSON.stringify({ ok: true,
      data: { messages: [root] } });
    throw new Error(`Unexpected CLI call: ${args.join(' ')}`);
  };
  const connector = createPersonalLarkConnector({ run });
  const found = await connector.sharedMessageFromLink(
    'https://applink.larksuite.com/client/thread/open?open_chat_id=oc_support&open_thread_id=omt_thread');
  assert.equal(found.id, 'om_root');
  assert.equal(found.author, 'Reporter');
  assert(calls.some(args => args.includes('+chat-messages-list') && args.includes('--end')));
});
