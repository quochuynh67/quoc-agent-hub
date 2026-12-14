export function documentUrl(text) {
  const matches = String(text || '').match(/https:\/\/[^\s<>"')]+/g) || [];
  for (const candidate of matches) {
    try {
      const url = new URL(candidate.replace(/[.,;!?]+$/, ''));
      if (/(^|\.)larksuite\.com$/i.test(url.hostname) &&
          /^\/(?:wiki|docx)\/[^/]+/.test(url.pathname) &&
          !url.username && !url.password) return url.href;
    } catch { /* Ignore malformed URLs. */ }
  }
  return null;
}

export function isDocumentSummaryRequest(text) {
  return /(?:tóm tắt|tổng hợp|giải thích|đọc|summari[sz]e|explain).*(?:tài liệu|wiki|doc|2\.10\.9|https:\/\/)|(?:tài liệu|wiki|doc|https:\/\/).*(?:tóm tắt|giải thích|summari[sz]e)/iu
    .test(String(text || ''));
}

export function requestedDocumentUrl(message, context = []) {
  if (!isDocumentSummaryRequest(message?.text)) return null;
  return documentUrl(message.text) || [...context].reverse()
    .map(item => documentUrl(item.text)).find(Boolean) || null;
}
