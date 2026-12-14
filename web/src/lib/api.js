// Same-origin launcher hands out the host token; the Agent Hub API runs on its own port.
export const DEFAULT_ENDPOINT = 'http://127.0.0.1:8787';
const ENDPOINT_KEY = 'agentHubEndpoint';

export function getEndpoint() {
  try { return localStorage.getItem(ENDPOINT_KEY) || DEFAULT_ENDPOINT; } catch { return DEFAULT_ENDPOINT; }
}

export function saveEndpoint(value) {
  try { localStorage.setItem(ENDPOINT_KEY, value); } catch { /* storage may be blocked */ }
}

// Local http is allowed only for loopback; anything else must be https.
export function checkEndpoint(value) {
  const url = new URL(value);
  const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (url.protocol !== 'https:' && !local) throw new Error('Nhập URL HTTPS của Agent Hub trên máy host.');
  return url.origin;
}

export async function localPairToken() {
  const response = await fetch('/api/local-pair', { cache: 'no-store' });
  if (!response.ok) throw new Error('Host local chưa sẵn sàng. Kiểm tra launcher trên máy này.');
  const data = await response.json();
  if (typeof data.token !== 'string') throw new Error('Launcher không trả về token.');
  return data.token;
}

export async function api(endpoint, token, path, { body, timeout = 25000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${endpoint}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Lỗi ${response.status}`);
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Host phản hồi quá lâu. Thử lại sau ít phút.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
