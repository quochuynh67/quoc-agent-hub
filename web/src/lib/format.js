export function formatDateTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return 'Chưa rõ thời gian';
  return date.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function formatTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

export function isToday(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return false;
  const now = new Date();
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
}

export function countdown(target, now) {
  const next = target ? new Date(target) : null;
  if (!next || Number.isNaN(next.getTime())) return null;
  const seconds = Math.max(0, Math.round((next.getTime() - now) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export function pluralize(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

// Keeps only Lark AppLinks whose chat/thread id matches the message target.
const LARK_HOSTS = ['applink.larksuite.com', 'applink.feishu.cn'];
export function larkItemUrl(item) {
  if (!item || (item.source !== 'lark_personal' && item.source !== 'lark')) return null;
  const targetId = item.targetId;
  const raw = item.messageUrl || item.chatUrl ||
    (typeof targetId === 'string' && /^oc_[\w-]+$/.test(targetId)
      ? `https://applink.larksuite.com/client/chat/open?openChatId=${targetId}` : null);
  if (typeof raw !== 'string') return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || !LARK_HOSTS.includes(url.hostname)) return null;
  const params = url.searchParams;
  if (url.pathname === '/client/thread/open') {
    const threadId = params.get('open_thread_id');
    if (params.get('open_chat_id') !== targetId || params.get('openchatid') !== targetId ||
      !threadId || !/^omt_[\w-]+$/.test(threadId) || params.get('openthreadid') !== threadId) return null;
  } else if (url.pathname !== '/client/chat/open' || params.get('openChatId') !== targetId) {
    return null;
  }
  return url.toString();
}
