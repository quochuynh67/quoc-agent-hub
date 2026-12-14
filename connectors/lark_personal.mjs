import { larkLinks } from '../lark_links.mjs';
import { looksLikeBug } from '../work_intent.mjs';
import { normalizePeople, peopleFromPrivateChats } from '../direct_message.mjs';
import { mentionsIdentity } from '../work_queue.mjs';

export function larkErrorMessage(error) {
  const raw = String(error?.message || error || '');
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return `Lark ${parsed.error.code || ''}: ${parsed.error.message}`.trim();
  } catch { /* CLI also returns plain text errors. */ }
  if (/99991403|(?:monthly|month.s) api call quota.*exceed|quota.*month/i.test(raw)) {
    return 'Lark API trả mã 99991403 (báo vượt quota tháng); chưa xác nhận số lượt trên Lark Admin. Host sẽ thử lại sau 30 phút.';
  }
  return raw.split('\n').find(Boolean)?.slice(0, 300) || 'Lark CLI lỗi';
}

export function recordsFromCli(value) {
  const queue = [value];
  const seen = new Set();
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    seen.add(node);
    if (Array.isArray(node)) {
      if (node.some(item => item && typeof item === 'object' &&
          (item.message_id || item.msg_type))) return node;
      queue.push(...node);
      continue;
    }
    for (const key of ['messages', 'items', 'results', 'records', 'data']) {
      if (node[key]) queue.push(node[key]);
    }
  }
  return [];
}

export function readableLarkText(value) {
  const text = String(value || '');
  if (!/<\/?(?:p|div|br|li|ul|ol|blockquote|strong|b|em|i|span|a)\b[^>]*>/i.test(text)) {
    return text;
  }
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return text
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(?:p|div|li|ul|ol|blockquote)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (match, entity) => {
      if (entity[0] !== '#') return entities[entity.toLowerCase()] ?? match;
      const hex = entity[1]?.toLowerCase() === 'x';
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff &&
        !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code) : match;
    })
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function messageText(message) {
  const content = message.content ?? message.body?.content ?? '';
  if (typeof content === 'string') {
    try {
      const parsed = JSON.parse(content);
      return readableLarkText(typeof parsed.text === 'string' ? parsed.text : content);
    } catch { return readableLarkText(content); }
  }
  if (typeof content?.text === 'string') return readableLarkText(content.text);
  return '';
}

function messageTime(raw) {
  const value = Number(raw);
  const date = Number.isFinite(value)
      ? new Date(value < 10_000_000_000 ? value * 1000 : value)
      : new Date(raw);
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

export function normalizePersonalMessage(message, mentioned = false, selfId,
  { allowSelf = false } = {}) {
  if (!message?.message_id || !message?.chat_id || message.deleted) return null;
  if (!allowSelf && selfId && message.sender?.id === selfId) return null;
  const text = messageText(message);
  if (!text.trim()) return null;
  return {
    source: 'lark_personal',
    targetId: message.chat_id,
    targetName: message.chat_name || message.chat_partner?.name ||
      (message.chat_type === 'p2p' ? message.sender?.name : null) || message.chat_id,
    id: message.message_id,
    threadId: message.thread_id || message.message_id,
    hasThread: Boolean(message.thread_id),
    ...larkLinks(message, message.chat_id),
    text,
    author: message.sender?.name || message.sender?.id || 'Unknown',
    authorId: message.sender?.id || null,
    selfId: selfId || null,
    mentionedUsers: (message.mentions || []).filter(mention => /^ou_[\w-]+$/.test(mention.id || ''))
      .map(mention => ({ id: mention.id, name: mention.name || '' })),
    time: messageTime(message.create_time),
    mentionsMe: mentioned,
    isBug: looksLikeBug(text),
    senderType: message.sender?.sender_type || 'unknown',
    botDirect: message.botDirect === true,
  };
}

export function createPersonalLarkConnector({ run, options = {} }) {
  const command = options.command || 'lark-cli';
  const discoveredTargets = new Map();
  const messageCache = new Map();
  const directRecipients = new Map();
  let selfContactCache = null;
  let selfId;
  let assistantAppId;
  let canSend = false;
  let canSendBot = false;
  let canRead = false;
  let quotaBlockedUntil = 0;
  let lastSearchAt = 0;
  let lastResult;
  let eventConnected = false;
  let userCliQueue = Promise.resolve();
  const pushedMessages = new Map();
  const searchIntervalMs = Math.max(1, Number(options.searchIntervalMinutes) || 30) * 60_000;
  const lookbackDays = Math.max(1, Math.min(30, Number(options.lookbackDays) || 7));

  async function cli(args, timeout = 60_000) {
    const commandArgs = options.profile ? ['--profile', options.profile, ...args] : args;
    const readOnly = (args[0] === 'auth' && args[1] === 'status') ||
      (args[0] === 'im' && ['+messages-search', '+chat-list', '+chat-messages-list',
        '+threads-messages-list', '+messages-mget'].includes(args[1])) ||
      (args[0] === 'contact' && args[1] === '+search-user') ||
      (args[0] === 'drive' && args[1] === '+search') ||
      (args[0] === 'docs' && args[1] === '+fetch');
    const invoke = async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const output = await run(command, commandArgs, { timeout, maxOutput: 500_000 });
          const parsed = JSON.parse(output);
          if (parsed.ok === false) throw new Error(parsed.error?.message || 'Lark CLI failed');
          return parsed;
        } catch (error) {
          if (!readOnly || attempt >= 2 ||
              !/token already refreshed by another process/i.test(String(error.message || error))) throw error;
          await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        }
      }
    };
    if (args.includes('user') || args[0] === 'auth') {
      const pending = userCliQueue.then(invoke, invoke);
      userCliQueue = pending.catch(() => {});
      return pending;
    }
    return invoke();
  }

  async function status() {
    try {
      const result = await cli(['auth', 'status', '--json'], 10_000);
      assistantAppId = result.appId || assistantAppId;
      const user = result.identities?.user;
      selfId = user?.openId || selfId;
      const scopes = new Set(String(user?.scope || '').split(/[\s,]+/));
      canSend = scopes.has('im:message.send_as_user') && scopes.has('im:message');
      const bot = result.identities?.bot;
      canSendBot = bot?.available === true || bot?.status === 'ready';
      canRead = !user?.scope || (scopes.has('search:message') &&
        scopes.has('im:message.reactions:read'));
      for (const target of discoveredTargets.values()) target.canSend = canSend;
      return {
        id: 'lark_personal', name: 'Lark cá nhân',
        connected: user?.available === true || user?.status === 'ready',
        detail: `${user?.userName || user?.message || 'Chưa đăng nhập'}${canRead ? '' : ' · thiếu quyền đọc tin'}`,
        appId: result.appId || null,
        profile: options.profile || null,
        userOpenId: user?.openId || null,
        grantedAt: user?.grantedAt || null,
        canSend, canRead, canSendBot,
      };
    } catch (error) {
      canSend = false;
      canSendBot = false;
      canRead = false;
      return { id: 'lark_personal', name: 'Lark cá nhân', connected: false,
        detail: String(error.message || error) };
    }
  }

  async function search(query, { atMe = false, atChatterId = null } = {}) {
    const start = new Date(Date.now() - lookbackDays * 86_400_000)
        .toISOString().slice(0, 19) + '+00:00';
    return cli(['im', '+messages-search', '--as', 'user', '--query', query,
      '--start', start, '--page-size', '50', '--page-limit', '4',
      '--no-reactions', '--format', 'json', ...(atMe ? ['--is-at-me'] : []),
      ...(atChatterId ? ['--at-chatter-ids', atChatterId] : [])], 90_000);
  }

  async function listMessages({ forceSearch = false } = {}) {
    const connection = await status();
    if (!connection.connected) return { items: [], testItems: [], errors: [connection.detail] };
    if (!forceSearch && eventConnected && (pushedMessages.size > 0 || lastResult) &&
        Date.now() - lastSearchAt < searchIntervalMs) {
      return { ...(lastResult || { testItems: [], errors: [] }),
        items: [...new Map([...pushedMessages.values(),
        ...(lastResult?.items || [])].map(item => [item.id, item])).values()]
        .sort((a, b) => b.time.localeCompare(a.time)).slice(0, 200) };
    }
    if (!canRead) return { items: [], testItems: [], errors: [
      'Lark thiếu quyền search:message và im:message.reactions:read; cấp lại cùng quyền gửi để tải inbox.',
    ] };
    if (Date.now() < quotaBlockedUntil) return { items: [...pushedMessages.values()],
      testItems: [], errors: [larkErrorMessage('99991403')] };
    const byId = new Map();
    const testById = new Map();
    const appIds = new Set();
    const errors = [];
    function add(raw, { fromAtMe = false } = {}) {
      const mentions = raw.mentions || [];
      const ownerMention = mentions.some(mention => mention.id === selfId) ||
        (fromAtMe && mentions.length === 0);
      const assistantMention = mentions.some(mention =>
        mention.id === options.botOpenId || mention.id === assistantAppId);
      if (!ownerMention && !assistantMention) return; // --at-chatter-ids may also return @all.
      if (raw.sender?.sender_type === 'app' && raw.message_id) appIds.add(raw.message_id);
      if (selfId && raw.sender?.id === selfId && !assistantMention) {
        const item = normalizePersonalMessage(raw, false);
        if (item) testById.set(item.id, { ...item, selfTest: true });
        return;
      }
      const item = normalizePersonalMessage(raw, true, selfId,
        { allowSelf: assistantMention });
      if (item) item.assistantMention = assistantMention;
      if (item && !byId.has(item.id)) byId.set(item.id, item);
    }
    try {
      const result = await search('', { atMe: true });
      for (const raw of recordsFromCli(result)) add(raw, { fromAtMe: true });
    } catch (error) {
      const detail = larkErrorMessage(error);
      if (detail.includes('99991403')) quotaBlockedUntil = Date.now() + 30 * 60_000;
      errors.push(`Lark @me: ${detail}`);
    }
    if (options.botOpenId && quotaBlockedUntil <= Date.now()) {
      try {
        const result = await search('', { atChatterId: options.botOpenId });
        for (const raw of recordsFromCli(result)) add(raw);
      } catch (error) {
        const detail = larkErrorMessage(error);
        if (detail.includes('99991403')) quotaBlockedUntil = Date.now() + 30 * 60_000;
        errors.push(`Lark @Assistant: ${detail}`);
      }
    }
    if (quotaBlockedUntil > Date.now()) return { items: [...pushedMessages.values()],
      testItems: [], errors };
    const items = [...byId.values()].sort((a, b) => b.time.localeCompare(a.time)).slice(0, 200);
    const testItems = [...testById.values()].sort((a, b) => b.time.localeCompare(a.time)).slice(0, 10);
    for (const item of [...items, ...testItems]) {
      messageCache.set(item.id, item);
      discoveredTargets.set(item.targetId, {
        id: item.targetId, name: item.targetName, kind: 'chat', source: 'lark_personal',
        canSend,
      });
    }
    lastSearchAt = Date.now();
    lastResult = { items, testItems, errors,
      diagnostics: { selfMessages: testById.size, appMessages: appIds.size } };
    return { ...lastResult, items: [...new Map([...pushedMessages.values(), ...items]
      .map(item => [item.id, item])).values()]
      .sort((a, b) => b.time.localeCompare(a.time)).slice(0, 200) };
  }

  function ingestEvent(event, { botChat = false } = {}) {
    if (!event || event.type !== 'im.message.receive_v1' ||
        !/^om_[\w-]+$/.test(event.message_id || '') ||
        !/^oc_[\w-]+$/.test(event.chat_id || '') ||
        event.sender_type === 'bot') return null;
    // Chỉ chat đã cấu hình botDirectChatId là chat với Assistant; DM khác phải có tag mới được xử lý.
    const botDirect = botChat || (event.chat_type === 'p2p' && Boolean(options.botDirectChatId) &&
      event.chat_id === options.botDirectChatId);
    const raw = { message_id: event.message_id, chat_id: event.chat_id,
      chat_type: event.chat_type, content: event.content,
      create_time: event.create_time, thread_id: event.thread_id || event.root_id,
      botDirect,
      sender: { id: event.sender_id, sender_type: 'user' },
      mentions: Array.isArray(event.mentions) ? event.mentions : [] };
    const tagged = mentionsIdentity(raw.mentions, { selfId, botOpenId: options.botOpenId }) ||
      raw.mentions.some(mention => mention.id === assistantAppId);
    const ownerGroup = event.sender_id === selfId && event.chat_type !== 'p2p';
    if (ownerGroup && !raw.mentions.some(mention =>
      mention.id === options.botOpenId || mention.id === assistantAppId)) return null;
    const item = normalizePersonalMessage(raw, tagged, selfId,
      { allowSelf: raw.botDirect || ownerGroup });
    if (!item) return null;
    item.assistantMention = !raw.botDirect && raw.mentions.some(mention =>
      mention.id === options.botOpenId || mention.id === assistantAppId);
    item.botMentionName = item.assistantMention
      ? raw.mentions.find(mention => mention.id === options.botOpenId ||
        mention.id === assistantAppId)?.name || '' : '';
    pushedMessages.set(item.id, item);
    messageCache.set(item.id, item);
    discoveredTargets.set(item.targetId, { id: item.targetId, name: item.targetName,
      kind: 'chat', source: 'lark_personal', canSend });
    while (pushedMessages.size > 100) pushedMessages.delete(pushedMessages.keys().next().value);
    return item;
  }

  async function enrichEventMessage(item) {
    if (!item || !messageCache.has(item.id)) return item;
    const result = await cli(['im', '+messages-mget', '--as', 'bot',
      '--message-ids', item.id, '--no-reactions', '--format', 'json'], 30_000);
    const raw = recordsFromCli(result).find(message =>
      message.message_id === item.id && message.chat_id === item.targetId);
    if (!raw) return item;
    item.author = raw.sender?.name || item.author;
    item.text = messageText(raw) || item.text;
    item.targetName = raw.chat_name || item.targetName;
    item.mentionedUsers = (raw.mentions || []).filter(mention =>
      /^ou_[\w-]+$/.test(mention.id || '')).map(mention =>
      ({ id: mention.id, name: mention.name || '' }));
    item.messageUrl = raw.message_app_link || item.messageUrl;
    return item;
  }

  // Tin gần đây của một nhóm (oldest first), dùng để tóm tắt hội thoại khi được gọi trong nhóm.
  async function groupHistory(chatId, limit = 50) {
    if (!discoveredTargets.has(chatId)) throw new Error('Unknown Lark chat');
    // Lark chỉ cho page-size 1–50.
    const bounded = Math.max(1, Math.min(50, Number(limit) || 50));
    const result = await cli(['im', '+chat-messages-list', '--as', 'user', '--chat-id', chatId,
      '--order', 'desc', '--page-size', String(bounded), '--no-reactions', '--format', 'json'], 90_000);
    return recordsFromCli(result)
      .map(raw => ({ id: raw.message_id, text: messageText(raw).slice(0, 800),
        author: raw.sender?.name || raw.sender?.id || 'Unknown',
        time: messageTime(raw.create_time) }))
      .filter(item => item.text.trim())
      .sort((a, b) => a.time.localeCompare(b.time));
  }

  async function getThread(targetId, threadId) {
    if (!discoveredTargets.has(targetId)) throw new Error('Unknown Lark chat');
    const original = messageCache.get(threadId) ||
      [...messageCache.values()].find(item => item.threadId === threadId && item.targetId === targetId);
    let messages = [];
    try {
      let rawMessages;
      if (original?.botDirect) {
        const result = await cli(['im', '+chat-messages-list', '--chat-id', targetId,
          '--as', 'bot', '--order', 'desc', '--page-size', '50',
          '--no-reactions', '--format', 'json'], 90_000);
        rawMessages = recordsFromCli(result);
      } else if (original?.hasThread || /^omt_/.test(threadId)) {
        const result = await cli(['im', '+threads-messages-list', '--thread', threadId,
          '--as', original && pushedMessages.has(original.id) ? 'bot' : 'user',
          '--page-size', '50', '--page-limit', '2',
          '--no-reactions', '--format', 'json'], 90_000);
        rawMessages = recordsFromCli(result);
      } else {
        const result = await cli(['im', '+messages-mget', '--message-ids', threadId,
          '--as', 'user', '--no-reactions', '--format', 'json'], 90_000);
        const raw = recordsFromCli(result).find(item =>
          item.message_id === threadId && item.chat_id === targetId);
        if (!raw) throw new Error('Không tìm thấy tin gốc trong chat đã chọn');
        rawMessages = [raw, ...(raw.thread_replies || [])];
      }
      messages = rawMessages.map(raw => ({
        id: raw.message_id, text: messageText(raw),
        author: raw.sender?.name || raw.sender?.id || 'Unknown',
        authorId: raw.sender?.id || null,
        mentionedUsers: (raw.mentions || []).filter(mention => /^ou_[\w-]+$/.test(mention.id || ''))
          .map(mention => ({ id: mention.id, name: mention.name || '' })),
        self: (original?.botDirect && raw.sender?.sender_type === 'bot') ||
          (!!selfId && raw.sender?.id === selfId && !original?.botDirect),
        time: messageTime(raw.create_time),
      })).sort((a, b) => a.time.localeCompare(b.time));
    } catch (error) {
      throw new Error(`Không đọc được thread Lark mới nhất: ${larkErrorMessage(error)}`);
    }
    if (original && !messages.some(item => item.id === original.id)) {
      messages.unshift({ id: original.id, text: original.text,
        author: original.author, authorId: original.authorId,
        self: false, time: original.time });
    }
    return messages;
  }

  async function downloadImages(messageId, outputDir, targetId) {
    const message = messageCache.get(messageId);
    if (!message) throw new Error('Tin nhắn Lark chưa được tải');
    if (targetId && message.targetId !== targetId) throw new Error('Sai chat của tin nhắn');
    if (/\[Image\]/.test(message.text) && !/!?\[Image\]\(img_/.test(message.text)) {
      const result = await cli(['im', '+messages-mget', '--as',
        pushedMessages.has(messageId) ? 'bot' : 'user', '--message-ids', messageId,
        '--no-reactions', '--format', 'json'], 30_000);
      const rich = recordsFromCli(result).find(raw =>
        raw.message_id === messageId && raw.chat_id === message.targetId);
      if (rich) {
        message.text = messageText(rich) || message.text;
        message.mentionedUsers = (rich.mentions || message.mentionedUsers || [])
          .filter(person => /^ou_[\w-]+$/.test(person.id || ''))
          .map(person => ({ id: person.id, name: person.name || '' }));
      }
    }
    const keys = [...message.text.matchAll(/!?\[Image\]\((img_[a-zA-Z0-9_-]+)\)/g)]
        .map(match => match[1]).slice(0, 5);
    const paths = [];
    for (const [index, key] of keys.entries()) {
      const output = `${outputDir}/lark-image-${index + 1}.png`;
      const result = await cli(['im', '+messages-resources-download', '--as',
        pushedMessages.has(messageId) ? 'bot' : 'user',
        '--message-id', messageId, '--file-key', key, '--type', 'image',
        '--output', output, '--format', 'json'], 60_000);
      if (result.data?.saved_path) paths.push(result.data.saved_path);
    }
    return paths;
  }

  async function getMessageLink(targetId, messageId) {
    if (!/^oc_[\w-]+$/.test(targetId || '') || !/^om_[\w-]+$/.test(messageId || '')) {
      throw new Error('Tin Lark không hợp lệ');
    }
    const result = await cli(['im', '+messages-mget', '--as',
      pushedMessages.has(messageId) ? 'bot' : 'user', '--message-ids', messageId,
      '--no-reactions', '--format', 'json'], 30_000);
    const rich = recordsFromCli(result).find(raw => raw.message_id === messageId &&
      raw.chat_id === targetId);
    if (!rich) throw new Error('Không tìm thấy tin trong chat đã chọn');
    return larkLinks(rich, targetId);
  }

  function registerSharedMessage(raw) {
    const item = normalizePersonalMessage(raw, false, selfId, { allowSelf: true });
    if (!item) throw new Error('Không đọc được nội dung tin Lark đã chọn');
    messageCache.set(item.id, item);
    discoveredTargets.set(item.targetId, { id: item.targetId,
      name: item.targetName, kind: 'chat', source: 'lark_personal', canSend });
    return item;
  }

  async function sharedMessageById(messageId) {
    if (!/^om_[\w-]+$/.test(messageId || '')) throw new Error('Message ID Lark không hợp lệ');
    await status();
    const result = await cli(['im', '+messages-mget', '--as', 'user',
      '--message-ids', messageId, '--no-reactions', '--format', 'json'], 30_000);
    const raw = recordsFromCli(result).find(item => item.message_id === messageId);
    if (!raw) throw new Error('Tài khoản này không đọc được tin Lark đã chọn');
    return registerSharedMessage(raw);
  }

  async function sharedMessageByQuote(quote) {
    const text = String(quote || '').trim();
    if (text.length < 12 || text.length > 400) throw new Error('Đoạn trích cần từ 12 đến 400 ký tự');
    await status();
    const result = await cli(['im', '+messages-search', '--as', 'user',
      '--query', text, '--page-size', '50', '--page-limit', '2',
      '--no-reactions', '--format', 'json'], 60_000);
    const exact = recordsFromCli(result).filter(raw =>
      messageText(raw).replace(/\s+/g, ' ').toLocaleLowerCase()
        .includes(text.replace(/\s+/g, ' ').toLocaleLowerCase()));
    if (exact.length !== 1) throw new Error(exact.length
      ? `Tìm thấy ${exact.length} tin khớp đoạn trích; hãy gửi đoạn dài hơn để xác định đúng tin.`
      : 'Không tìm thấy tin khớp nguyên văn đoạn trích trong các chat bạn được xem.');
    return registerSharedMessage(exact[0]);
  }

  async function sharedMessageFromLink(rawUrl) {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' ||
        !['applink.larksuite.com', 'applink.feishu.cn'].includes(url.hostname)) {
      throw new Error('Link tin nhắn Lark không hợp lệ');
    }
    if (url.pathname === '/client/message/link/open' && url.searchParams.has('token')) {
      throw new Error('Lark chưa cung cấp API giải mã token của link này thành message ID. Hãy gửi thêm “trích: ...” với ít nhất 12 ký tự nguyên văn của tin gốc để mình tìm đúng thread.');
    }
    if (url.pathname === '/client/thread/open') {
      const chatId = url.searchParams.get('open_chat_id');
      const threadId = url.searchParams.get('open_thread_id');
      if (!/^oc_[\w-]+$/.test(chatId || '') || !/^omt_[\w-]+$/.test(threadId || '')) {
        throw new Error('Link thread Lark thiếu chat ID hoặc thread ID hợp lệ');
      }
      await status();
      const result = await cli(['im', '+threads-messages-list', '--as', 'user',
        '--thread', threadId, '--order', 'asc', '--page-size', '50',
        '--no-reactions', '--format', 'json'], 60_000);
      const messages = recordsFromCli(result).filter(raw => raw.chat_id === chatId);
      if (!messages.length) throw new Error('Không đọc được thread Lark này bằng tài khoản hiện tại');
      // Danh sách thread chỉ chứa reply; tin mở thread nằm trong lịch sử chat.
      // Không chọn reply đầu tiên vì đó có thể là ảnh hoặc một vấn đề khác.
      const firstReply = messages.reduce((earliest, raw) =>
        Date.parse(messageTime(raw.create_time)) < Date.parse(messageTime(earliest.create_time))
          ? raw : earliest);
      let pageToken = '';
      for (let page = 0; page < 10; page += 1) {
        const history = await cli(['im', '+chat-messages-list', '--as', 'user',
          '--chat-id', chatId, '--end', messageTime(firstReply.create_time),
          '--order', 'desc', '--page-size', '10',
          ...(pageToken ? ['--page-token', pageToken] : []),
          '--no-reactions', '--format', 'json'], 60_000);
        const root = recordsFromCli(history).find(raw => raw.chat_id === chatId &&
          raw.thread_id === threadId && raw.thread_message_position === '-1');
        if (root) return registerSharedMessage(root);
        pageToken = history.data?.page_token || '';
        if (!history.data?.has_more || !pageToken) break;
      }
      throw new Error('Đã đọc thread nhưng chưa tìm được tin mở đầu. Hãy tag bot ngay tại tin gốc hoặc gửi “trích: ...” để tìm đúng tin.');
    }
    throw new Error('Link này không có message ID để xác định đúng tin. Hãy gửi thêm “trích: ...” với nội dung nguyên văn của tin gốc.');
  }

  async function sendMessage({ targetId, replyTo, text, idempotencyKey,
    sendAs = 'user', format = 'text' }) {
    if (!['user', 'bot'].includes(sendAs)) throw new Error('Danh tính gửi Lark không hợp lệ');
    if (sendAs === 'bot' && !canSendBot) {
      await status();
      if (!canSendBot) throw new Error('Lark bot chưa sẵn sàng trong profile CLI này');
    }
    if (sendAs === 'user' && !canSend) throw new Error('Lark chưa cấp quyền gửi bằng tài khoản cá nhân');
    if (!discoveredTargets.has(targetId)) throw new Error('Unknown Lark chat');
    if (replyTo) {
      const original = messageCache.get(replyTo);
      if (!original || original.targetId !== targetId) {
        throw new Error('Tin nhắn trả lời không thuộc chat đã chọn');
      }
      // Trả lời của bot luôn gửi dạng markdown để link, danh sách và in đậm hiển thị đẹp.
      const asMarkdown = format === 'markdown' || sendAs === 'bot';
      return cli(['im', '+messages-reply', '--as', sendAs, '--message-id', replyTo,
        asMarkdown ? '--markdown' : '--text', text,
        ...(original.botDirect ? [] : ['--reply-in-thread']),
        ...(idempotencyKey ? ['--idempotency-key', idempotencyKey] : []),
        '--format', 'json'], 30_000);
    }
    if (sendAs === 'bot') throw new Error('Bot chỉ gửi trong thread đã chọn');
    return cli(['im', '+messages-send', '--as', 'user', '--chat-id', targetId,
      '--text', text, '--format', 'json'], 30_000);
  }

  // Ảnh gần đây do người nhận gửi trong chat riêng với chủ tài khoản (dùng cho việc xem bản lương, hóa đơn...).
  async function directImages(recipientId, outputDir, { limit = 3, maxAgeMs = 3 * 24 * 60 * 60_000 } = {}) {
    const context = await directContext(recipientId, { limit: 1 });
    const chatId = context.person?.p2pChatId;
    if (!chatId) return { person: context.person, paths: [], note: 'Chưa có chat riêng với người này' };
    const result = await cli(['im', '+chat-messages-list', '--as', 'user', '--chat-id', chatId,
      '--order', 'desc', '--page-size', '30', '--no-reactions', '--format', 'json'], 60_000);
    const candidates = recordsFromCli(result).filter(raw =>
      raw.sender?.id === recipientId && raw.msg_type === 'image' &&
      Date.now() - Date.parse(raw.create_time || 0) < maxAgeMs).slice(0, limit);
    const paths = [];
    for (const [index, raw] of candidates.entries()) {
      const key = (JSON.stringify(raw.body || raw).match(/img_[a-zA-Z0-9_-]+/) || [])[0];
      if (!key) continue;
      const output = `${outputDir}/image-${index + 1}.png`;
      const saved = await cli(['im', '+messages-resources-download', '--as', 'user',
        '--message-id', raw.message_id, '--file-key', key, '--type', 'image',
        '--output', output, '--format', 'json'], 60_000);
      if (saved.data?.saved_path) paths.push(saved.data.saved_path);
    }
    return { person: context.person, paths, note: paths.length ? '' : 'Không có ảnh gần đây từ người này' };
  }

  // Tìm tin theo từ khóa (chỉ đọc). Có thể giới hạn trong một chat. Kết quả có message_app_link để mở trong Lark.
  async function searchMessages({ query, chatId = null, limit = 10 }) {
    const bounded = Math.max(1, Math.min(20, Number(limit) || 10));
    const args = ['im', '+messages-search', '--as', 'user', '--query', query,
      '--page-size', String(bounded), '--format', 'json'];
    if (chatId) args.push('--chat-id', chatId);
    const result = await cli(args, 60_000);
    const messages = result.data?.messages || [];
    return messages.map(raw => ({
      id: raw.message_id, chatId: raw.chat_id,
      text: messageText(raw).slice(0, 300),
      author: raw.sender?.name || raw.sender?.id || 'Unknown',
      time: messageTime(raw.create_time),
      link: raw.message_app_link || null,
    }));
  }

  // Tìm nhóm theo tên (chỉ đọc).
  async function searchChats(query) {
    const result = await cli(['im', '+chat-search', '--as', 'user', '--query', query, '--format', 'json'], 60_000);
    return (result.data?.chats || []).map(chat => ({ id: chat.chat_id, name: chat.name || '' }));
  }

  // Bot gửi một tin mới vào chat (ví dụ chat riêng với chủ tài khoản). Không dùng cho chat người khác.
  async function sendToChat({ chatId, text, idempotencyKey, format = 'markdown' }) {
    if (!chatId || !text?.trim()) throw new Error('Thiếu chat hoặc nội dung');
    return cli(['im', '+messages-send', '--as', 'bot', '--chat-id', chatId,
      format === 'text' ? '--text' : '--markdown', text.trim(),
      ...(idempotencyKey ? ['--idempotency-key', idempotencyKey] : []),
      '--format', 'json'], 30_000);
  }

  async function reactToMessage({ targetId, messageId, emoji = 'THUMBSUP' }) {
    const original = messageCache.get(messageId);
    if (!original || original.targetId !== targetId) {
      throw new Error('Tin nhắn reaction không thuộc chat đã chọn');
    }
    return cli(['im', 'reactions', 'create', '--as', 'bot',
      '--params', JSON.stringify({ message_id: messageId }),
      '--data', JSON.stringify({ reaction_type: { emoji_type: emoji } }),
      '--format', 'json'], 30_000);
  }

  async function findPeople(query, { includeSelf = false } = {}) {
    const name = String(query || '').trim();
    if (name.length < 2 || name.length > 50) throw new Error('Nhập ít nhất 2 ký tự tên người nhận');
    await status();
    let people;
    try {
      const result = await cli(['contact', '+search-user', '--query', name,
        '--as', 'user', '--page-size', '20', '--format', 'json'], 30_000);
      people = normalizePeople(result, selfId);
    } catch (error) {
      if (!/contact:user:search|missing required scope/i.test(String(error.message || error))) throw error;
      const result = await cli(['im', '+chat-list', '--as', 'user', '--types', 'p2p',
        '--sort', 'active_time', '--page-size', '100', '--page-all',
        '--page-limit', '3', '--format', 'json'], 30_000);
      people = peopleFromPrivateChats(result, name, selfId);
    }
    if (!people.length) {
      const result = await cli(['im', '+chat-list', '--as', 'user', '--types', 'p2p',
        '--sort', 'active_time', '--page-size', '100', '--page-all',
        '--page-limit', '3', '--format', 'json'], 30_000);
      people = peopleFromPrivateChats(result, name, selfId);
    }
    if (includeSelf && !selfContactCache) {
      try {
        const own = await cli(['contact', '+search-user', '--user-ids', 'me',
          '--as', 'user', '--format', 'json'], 30_000);
        selfContactCache = normalizePeople(own, null).find(item => item.id === selfId) || null;
      } catch { /* Directory may be unavailable; keep the verified non-self results. */ }
    }
    if (includeSelf && selfContactCache) {
      const tokens = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase().match(/[a-z0-9]+/g) || [];
      const ownTokens = tokens(selfContactCache.name);
      if (tokens(name).every(token => ownTokens.includes(token)) &&
          !people.some(item => item.id === selfContactCache.id)) people.push(selfContactCache);
    }
    for (const person of people) directRecipients.set(person.id, person);
    return people;
  }

  async function listCompanyContacts() {
    await status();
    try {
      const result = await cli(['contact', '+search-user', '--as', 'user',
        '--exclude-external-users', '--page-size', '20',
        '--format', 'json'], 30_000);
      const people = normalizePeople(result, selfId);
      for (const person of people) directRecipients.set(person.id, person);
      return { people, recentOnly: false };
    } catch (error) {
      if (!/contact:user:search|missing required scope/i.test(String(error.message || error))) throw error;
      const result = await cli(['im', '+chat-list', '--as', 'user', '--types', 'p2p',
        '--sort', 'active_time', '--page-size', '20', '--format', 'json'], 30_000);
      const people = peopleFromPrivateChats(result, '', selfId);
      for (const person of people) directRecipients.set(person.id, person);
      return { people, recentOnly: true };
    }
  }

  async function findDocuments(title) {
    const query = String(title || '').trim();
    if (!query || [...query].length > 30) throw new Error('Tên tài liệu cần từ 1 đến 30 ký tự');
    const result = await cli(['drive', '+search', '--as', 'user', '--query', query,
      '--only-title', '--page-size', '20', '--format', 'json'], 30_000);
    const items = result.data?.results || result.data?.items || [];
    return items.map(searchDocumentResult).filter(Boolean).slice(0, 20);
  }

  function searchDocumentResult(item) {
    const title = String(item?.title || item?.title_highlighted || '')
      .replace(/<\/?(?:h|hb)>/giu, '').trim();
    const url = item?.url || item?.result_meta?.url;
    if (!title || !url) return null;
    const excerpt = String(item.summary_highlighted || '')
      .replace(/<\/?(?:h|hb)>/giu, '').slice(0, 300);
    return { title, url, type: item.doc_type || item?.result_meta?.doc_types ||
      item.type || '', ...(excerpt ? { excerpt } : {}) };
  }

  async function searchDocuments(query) {
    const keyword = String(query || '').trim();
    if (!keyword || [...keyword].length > 30) throw new Error('Từ khóa tài liệu cần từ 1 đến 30 ký tự');
    const result = await cli(['drive', '+search', '--as', 'user',
      '--query', keyword, '--page-size', '20', '--format', 'json'], 30_000);
    return { documents: (result.data?.results || result.data?.items || [])
      .map(searchDocumentResult).filter(Boolean),
      hasMore: result.data?.has_more === true };
  }

  async function findGroupDocuments(chatId, query) {
    if (!discoveredTargets.has(chatId)) throw new Error('Chưa nhận diện được nhóm Lark này');
    const keyword = String(query || '').trim();
    if (!keyword || [...keyword].length > 30) throw new Error('Từ khóa tài liệu cần từ 1 đến 30 ký tự');
    const result = await cli(['drive', '+search', '--as', 'user',
      '--chat-ids', chatId, '--query', keyword, '--page-size', '20',
      '--format', 'json'], 30_000);
    const items = result.data?.results || result.data?.items || [];
    return { documents: items.map(searchDocumentResult).filter(Boolean),
      hasMore: result.data?.has_more === true };
  }

  async function readSharedDocument(url) {
    const result = await cli(['docs', '+fetch', '--doc', url, '--as', 'bot',
      '--doc-format', 'markdown', '--format', 'json'], 45_000);
    const content = result.data?.document?.content;
    if (!content || typeof content !== 'string') {
      throw new Error('Lark chưa trả nội dung tài liệu cho bot');
    }
    return { url, content: content.slice(0, 35_000), truncated: content.length > 35_000 };
  }

  async function directContext(recipientId, { limit = 20 } = {}) {
    const person = directRecipients.get(recipientId);
    if (!person) throw new Error('Hãy tìm và chọn lại người nhận trong danh bạ');
    if (!person.p2pChatId) {
      try {
        const listed = await cli(['im', '+chat-list', '--as', 'user', '--types', 'p2p',
          '--sort', 'active_time', '--page-size', '100', '--page-all',
          '--page-limit', '3', '--format', 'json'], 30_000);
        person.p2pChatId = (listed.data?.chats || []).find(chat =>
          chat.p2p_target_id === recipientId && chat.p2p_target_type === 'user')?.chat_id || '';
      } catch { /* Directory facts remain available without chat history. */ }
    }
    if (!person.p2pChatId) return { person, messages: [], note: 'Chưa có lịch sử chat riêng để tham khảo' };
    try {
      const boundedLimit = Math.max(1, Math.min(50, Number(limit) || 20));
      const result = await cli(['im', '+chat-messages-list', '--as', 'user',
        '--chat-id', person.p2pChatId, '--order', 'desc', '--page-size', String(boundedLimit),
        '--no-reactions', '--format', 'json'], 30_000);
      const messages = recordsFromCli(result)
        .filter(item => item.sender?.sender_type !== 'app')
        .slice(0, boundedLimit).reverse().map(item => ({
          author: item.sender?.id === selfId ? 'Bạn' : person.name,
          text: messageText(item).slice(0, 1000),
          time: item.create_time || null,
        })).filter(item => item.text.trim());
      return { person, messages, note: messages.length
        ? `Đã đọc ${messages.length} tin gần đây trong chat riêng`
        : 'Chưa có tin nhắn riêng để tham khảo' };
    } catch (error) {
      return { person, messages: [], note: `Không đọc được lịch sử chat: ${larkErrorMessage(error)}` };
    }
  }

  async function recentBotDirect(chatId) {
    if (!/^oc_[\w-]+$/.test(chatId || '')) throw new Error('ID chat bot không hợp lệ');
    await status();
    const args = ['im', '+chat-messages-list', '--chat-id', chatId,
      '--order', 'desc', '--page-size', '50', '--no-reactions', '--format', 'json'];
    let result;
    try {
      result = await cli([args[0], args[1], '--as', 'bot', ...args.slice(2)], 30_000);
    } catch (error) {
      if (!/rate.limit|HTTP 429|\b429\b/i.test(String(error.message || error))) throw error;
      result = await cli([args[0], args[1], '--as', 'user', ...args.slice(2)], 30_000);
    }
    const records = recordsFromCli(result);
    const replies = new Set(records.filter(raw =>
      raw.sender?.sender_type === 'app' && raw.reply_to).map(raw => raw.reply_to));
    const items = records.filter(raw => raw.sender?.id === selfId).map(raw =>
      ingestEvent({ type: 'im.message.receive_v1', message_id: raw.message_id,
        chat_id: chatId, chat_type: 'p2p', content: raw.content,
        create_time: raw.create_time, sender_id: raw.sender.id,
        thread_id: raw.thread_id || raw.root_id,
      }, { botChat: true })).filter(Boolean);
    return { items, replies };
  }

  async function sendDirect({ recipientId, markdown, idempotencyKey }) {
    if (!directRecipients.has(recipientId)) {
      throw new Error('Người nhận chưa được xác minh trong danh bạ');
    }
    await status();
    if (!canSend) throw new Error('Lark chưa cấp quyền gửi bằng tài khoản cá nhân');
    return cli(['im', '+messages-send', '--as', 'user', '--user-id', recipientId,
      '--markdown', markdown,
      ...(idempotencyKey ? ['--idempotency-key', idempotencyKey] : []),
      '--format', 'json'], 30_000);
  }

  return {
    id: 'lark_personal', status, listMessages, getThread, groupHistory, sendToChat, directImages, searchMessages, searchChats,
    downloadImages,
    getMessageLink, enrichEventMessage, reactToMessage, sharedMessageById, sharedMessageByQuote, sharedMessageFromLink,
    listTargets: () => [...discoveredTargets.values()],
    hasTarget: id => discoveredTargets.has(id),
    sendMessage,
    ingestEvent,
    setEventConnected: value => { eventConnected = value === true; },
    findPeople, listCompanyContacts, findDocuments, findGroupDocuments, searchDocuments, readSharedDocument,
    directContext, recentBotDirect, sendDirect,
  };
}
