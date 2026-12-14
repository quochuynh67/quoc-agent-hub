import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

export function directRequestHint(input) {
  const text = String(input || '').trim().slice(0, 1000);
  const match = text.match(/(?:gửi|gởi|send|nhắn|chia sẻ)\s+.+?\s+(?:cho|tới|đến|to)\s+(.+?)(?:[.!?]|$)/iu);
  return { instruction: text, recipientQuery: match?.[1]?.trim() || '' };
}

export function safeDirectIntroduction(instruction) {
  const request = String(instruction || '').trim();
  if (/^(?:ok|okay|oke|ừ|vâng|dạ|đã nhận|cảm ơn|thanks)(?:[\s.,!]+(?:ok|okay|oke|ừ|vâng|dạ|đã nhận|cảm ơn|thanks))*[\s.,!]*$/iu.test(request)) {
    return request.slice(0, 150);
  }
  if (/\b(?:review|kiểm tra|xem giúp|đánh giá)\b/iu.test(request)) {
    return 'Mình gửi bạn tài liệu này, nhờ bạn xem giúp nhé.';
  }
  return 'Mình gửi bạn tài liệu này nhé.';
}

export function normalizePeople(result, selfId) {
  const users = result?.data?.users || result?.users || [];
  if (!Array.isArray(users)) return [];
  return users.filter(user => {
    const id = user.open_id || user.openId || user.user_id;
    return /^ou_[\w-]+$/.test(id || '') && id !== selfId;
  }).slice(0, 20).map(user => ({
    id: user.open_id || user.openId || user.user_id,
    name: user.name || user.localized_name || user.display_name || 'Không rõ tên',
    email: user.enterprise_email || '',
    department: user.department || '',
    hasChatted: user.has_chatted === true || !!user.p2p_chat_id,
    chatHint: user.chat_recency_hint || '',
    p2pChatId: user.p2p_chat_id || '',
  }));
}

export function peopleFromPrivateChats(result, query, selfId) {
  const chats = result?.data?.chats || result?.chats || [];
  if (!Array.isArray(chats)) return [];
  const needle = String(query || '').normalize('NFC').toLocaleLowerCase('vi').trim();
  return chats.filter(chat => chat.chat_mode === 'p2p' &&
    chat.p2p_target_type === 'user' &&
    /^ou_[\w-]+$/.test(chat.p2p_target_id || '') &&
    chat.p2p_target_id !== selfId &&
    String(chat.name || '').normalize('NFC').toLocaleLowerCase('vi').includes(needle))
    .slice(0, 20).map(chat => ({
      id: chat.p2p_target_id, name: chat.name, email: '', department: '',
      hasChatted: true, chatHint: 'Chat riêng đã có', p2pChatId: chat.chat_id,
    }));
}

export async function markdownDocument({ markdownText, markdownPath }, allowedRoots) {
  if (markdownText && markdownPath) throw new Error('Chọn nội dung dán hoặc file Markdown, không dùng cả hai');
  let text;
  let source;
  if (markdownPath) {
    const file = path.resolve(String(markdownPath));
    if (!/\.(?:md|markdown)$/i.test(file)) throw new Error('Chỉ đọc file .md hoặc .markdown');
    const realFile = await fs.realpath(file);
    const roots = await Promise.all(allowedRoots.map(root => fs.realpath(root).catch(() => null)));
    if (!roots.some(root => root && (realFile === root || realFile.startsWith(`${root}${path.sep}`)))) {
      throw new Error('File Markdown phải nằm trong thư mục source đã cho phép');
    }
    const stat = await fs.stat(realFile);
    if (!stat.isFile() || stat.size > 20_000) throw new Error('File Markdown phải dưới 20 KB');
    text = await fs.readFile(realFile, 'utf8');
    source = file;
  } else {
    text = String(markdownText || '');
    source = 'Nội dung dán';
  }
  if (!text.trim() || text.length > 20_000) throw new Error('Nội dung Markdown phải từ 1 đến 20.000 ký tự');
  if (/!\[[^\]]*\]\([^)]*\)/.test(text)) {
    throw new Error('Ảnh trong Markdown chưa được hỗ trợ khi gửi tin riêng');
  }
  return { text, source, hash: createHash('sha256').update(text).digest('hex') };
}

export function directMessageBody(intro, document) {
  const opening = String(intro || '').trim();
  if (!opening || opening.length > 1500) throw new Error('Lời nhắn phải từ 1 đến 1.500 ký tự');
  return `${opening}\n\n---\n\n${document.text}`;
}

export function chatStyleEvidence(messages, limit = 24) {
  if (!Array.isArray(messages)) return '';
  return messages.slice(-limit).filter(item => item?.author && item?.text)
    .map(item => `${item.author}: ${String(item.text).replace(/\s+/g, ' ').slice(0, 320)}`)
    .join('\n').slice(-6500);
}

export function documentIntroForHistory(messages, title, url) {
  const own = Array.isArray(messages) ? messages.filter(item => item?.author === 'Bạn') : [];
  const anhEm = own.filter(item => /\banh\b/iu.test(item.text || '') &&
    /\bem\b/iu.test(item.text || '')).length >= 2;
  return `${anhEm ? 'Anh gửi em' : 'Mình gửi bạn'} tài liệu ${title} nhé: ${url}`;
}
