// Chỉ các tin có người dùng hiện tại hoặc AI Assistant được tag mới vào hàng việc cần xử lý.
// Tin không tag không được quét, phân tích hay tự trả lời, kể cả khi có từ khóa "bug".
// Tin chat trực tiếp với Assistant (botDirect) là yêu cầu rõ ràng gửi tới Assistant nên được giữ lại.

export function mentionsIdentity(mentions = [], { selfId, botOpenId } = {}) {
  return (mentions || []).some(mention => {
    const id = mention?.id;
    return Boolean(id) && (id === selfId || id === botOpenId);
  });
}

export function isTaggedWork(item) {
  if (!item || item.selfTest) return false;
  return item.mentionsMe === true || item.assistantMention === true || item.botDirect === true;
}

export function filterTaggedWork(items = []) {
  return items.filter(isTaggedWork);
}

// Follow-up trong thread: sau khi bạn hoặc Assistant đã được tag trong một thread, các tin tiếp theo
// của chủ tài khoản trong cùng thread được xử lý theo ngữ cảnh nếu nhắc tới bạn/Assistant hoặc là
// lựa chọn số đang chờ. Thread không hoạt động quá ACTIVE_MS sẽ không được theo nữa.
export const ACTIVE_THREAD_MS = 2 * 60 * 60_000;
const topicPattern = /quoc|huynh|assistant|tro ly/u;

export function threadKey(item) {
  return `${item.source}:${item.targetId}:${item.threadId || item.id}`;
}

export function markActiveThread(map, item, now = Date.now()) {
  map.set(threadKey(item), now);
  for (const [key, at] of map) if (now - at > ACTIVE_THREAD_MS) map.delete(key);
}

export function isThreadFollowUp(item, map, { pendingChoice = false, now = Date.now() } = {}) {
  if (!item || item.selfTest || isTaggedWork(item)) return false;
  if (!item.selfId || item.authorId !== item.selfId) return false;
  const at = map.get(threadKey(item));
  if (!at || now - at > ACTIVE_THREAD_MS) return false;
  if (pendingChoice) return true;
  const normalized = String(item.text || '').normalize('NFD')
    .replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').toLowerCase();
  return topicPattern.test(normalized);
}

export function filterWorkQueue(items = [], map, { pendingChoice = () => false, now = Date.now() } = {}) {
  return items.filter(item => {
    if (isTaggedWork(item)) return true;
    const followUp = isThreadFollowUp(item, map, { pendingChoice: pendingChoice(item), now });
    if (followUp) item.threadFollowUp = true;
    return followUp;
  });
}
