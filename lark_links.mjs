const hosts = new Set(['applink.larksuite.com', 'applink.feishu.cn']);

export function larkLinks(message, chatId) {
  if (!/^oc_[\w-]+$/.test(chatId || '')) return {};
  const raw = message?.message_app_link;
  if (typeof raw === 'string') {
    try {
      const url = new URL(raw);
      const sameChat = url.searchParams.get('openChatId') === chatId ||
        (url.searchParams.get('open_chat_id') === chatId &&
         url.searchParams.get('openchatid') === chatId);
      const threadId = url.searchParams.get('open_thread_id');
      const validThread = url.pathname === '/client/thread/open' &&
        /^omt_[\w-]+$/.test(threadId || '') &&
        url.searchParams.get('openthreadid') === threadId;
      const positionedChat = url.pathname === '/client/chat/open' &&
        url.searchParams.has('position');
      if (url.protocol === 'https:' && hosts.has(url.hostname) &&
          sameChat && (validThread || positionedChat)) {
        return { messageUrl: url.toString() };
      }
    } catch { /* Fall back to the conversation link. */ }
  }
  const position = Number(message?.message_position);
  const threadId = message?.thread_id;
  if (/^omt_[\w-]+$/.test(threadId || '')) {
    const thread = new URL('https://applink.larksuite.com/client/thread/open');
    thread.searchParams.set('open_chat_id', chatId);
    thread.searchParams.set('open_thread_id', threadId);
    thread.searchParams.set('openchatid', chatId);
    thread.searchParams.set('openthreadid', threadId);
    const threadPosition = Number(message?.thread_message_position);
    if (Number.isSafeInteger(threadPosition) && threadPosition >= 0 &&
        message?.thread_message_position != null) {
      thread.searchParams.set('thread_position', String(threadPosition));
    }
    return { messageUrl: thread.toString() };
  }
  const url = new URL('https://applink.larksuite.com/client/chat/open');
  url.searchParams.set('openChatId', chatId);
  if (Number.isSafeInteger(position) && position >= 0 &&
      message?.message_position != null) {
    url.searchParams.set('position', String(position));
    return { messageUrl: url.toString() };
  }
  return { chatUrl: url.toString() };
}
