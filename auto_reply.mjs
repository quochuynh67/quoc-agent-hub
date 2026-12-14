import { createHash } from 'node:crypto';
import { explicitCcPeople } from './bug_followup.mjs';

function xml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export function replyKey(message, phase) {
  return createHash('sha256').update(`${message.source}:${message.id}:${phase}`)
    .digest('hex').slice(0, 40);
}

export function repliesAfterMessage(thread, message) {
  const originalTime = Date.parse(message.time || '');
  const originalIndex = thread.findIndex(item => item.id === message.id);
  return thread.filter((item, index) => {
    if (item.id === message.id) return false;
    const time = Date.parse(item.time || '');
    if (Number.isFinite(originalTime) && Number.isFinite(time)) return time >= originalTime;
    return originalIndex >= 0 && index > originalIndex;
  });
}

export function parseReplyDecision(output) {
  let value;
  try { value = JSON.parse(String(output || '').trim()); }
  catch { return { send: false, reason: 'Agent chưa xác nhận được thông tin mới' }; }
  const reply = typeof value?.reply === 'string' ? value.reply.trim() : '';
  const reason = typeof value?.reason === 'string' ? value.reason.trim().slice(0, 500) : '';
  if (value?.send !== true || !reason || !reply || reply.length > 3500) {
    return { send: false, reason: reason || 'Chưa có phát hiện quan trọng được kiểm chứng' };
  }
  return { send: true, reason, reply };
}

export function formatAutomatedReply(message, draft) {
  const body = String(draft || '').trim();
  if (!body || body.length > 3500) throw new Error('Bản nháp tự trả lời không hợp lệ');
  if (message.selfTest) throw new Error('Không tự trả lời tin nhắn thử của chính bạn');
  if (message.source === 'lark_personal' || message.source === 'lark') {
    if (!/^ou_[\w-]+$/.test(message.authorId || '')) {
      throw new Error('Không có open_id của người báo bug để tag lại');
    }
    const reporter = `<at user_id="${message.authorId}">${xml(message.author)}</at>`;
    const cc = explicitCcPeople(message)
      .filter(user => /^ou_[\w-]+$/.test(user.id || '') && user.id !== message.authorId &&
        user.id !== message.selfId)
      .slice(0, 3)
      .map(user => `<at user_id="${user.id}">${xml(user.name || '')}</at>`);
    return `${reporter} ${body}${cc.length ? `\nCC: ${cc.join(' ')}` : ''}`;
  }
  if (message.source === 'slack') {
    if (!/^[UW][A-Z0-9]+$/.test(message.authorId || '')) {
      throw new Error('Không có Slack user ID của người báo bug');
    }
    return `<@${message.authorId}> ${body}`;
  }
  throw new Error('Nguồn tin nhắn chưa hỗ trợ tự trả lời');
}
