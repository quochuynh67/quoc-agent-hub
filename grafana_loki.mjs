import { spawnSync } from 'node:child_process';

// Loki đi qua Bifrost MCP gateway (tool Grafana-query_loki_logs), không gọi Grafana API bằng SA token.
// Key Bifrost (x-bf-vk) lấy từ biến môi trường AGENT_HUB_BIFROST_VK, hoặc Keychain macOS
// (service "agent-hub-bifrost"). Key không bao giờ được ghi vào config hay log.
const DEFAULT_URL = 'https://bifrost.stacktech.org/mcp';
const DEFAULT_UID = 'bflqlawyt93pcf';
const TOOL = 'Grafana-query_loki_logs';

// Ưu tiên TraceId (khóa chính xác nhất, khớp giữa các service), sau đó CID / request ID.
export function findIdentifier(report) {
  const text = String(report || '');
  const trace = text.match(/\btrace[_ -]?id\s*[:=]?\s*([a-f0-9]{16,64})\b/i)?.[1]
    || text.match(/\b([a-f0-9]{32})\b/i)?.[1];
  if (trace) return { kind: 'trace', value: trace.toLowerCase() };
  // Báo bug thường chỉ có cid, conversation id hoặc chat record ID, không có trace ID.
  // Chat record ID / conversation ID là số dài (15–25 chữ số) và khớp với conversationId trong log.
  const records = [...new Set([...text.matchAll(/(?:chat[_ -]?record[_ -]?id|conversation[_ -]?id|conversationid|record[_ -]?id)\s*[:=]?\s*(\d{10,25})/gi)]
    .map(match => match[1]))].slice(0, 5);
  if (records.length) return { kind: 'chat_record', value: records.join('|'), values: records };
  const other = text.match(/\b(?:cid|request[_ -]?id)\s*[:=]?\s*([\w-]{3,100})/i)?.[1];
  if (other) return { kind: 'id', value: other };
  return null;
}

export function buildLogQuery(selector, report) {
  const stream = String(selector || '').trim();
  if (!/^\{[\w,=~!" .:|/-]+\}$/.test(stream) || !/\w+\s*[=!~]/.test(stream)) {
    throw new Error('Cần LogQL stream selector hợp lệ, ví dụ {service="backend"}');
  }
  const found = findIdentifier(report);
  if (!found) throw new Error('Báo cáo chưa có cid, trace ID hoặc request ID để tra log chính xác');
  if (found.kind === 'chat_record') {
    // Nhiều chat record: một truy vấn regex cho tất cả ID thay vì nhiều lần gọi.
    const pattern = found.values.map(value => value.replace(/\D/g, '')).join('|');
    return { expression: `${stream} |~ ${JSON.stringify(pattern)}`, identifier: found };
  }
  // Số ngắn như cid=752 dễ khớp nhầm (7520, 1752): chỉ khớp đúng từ.
  if (/^\d+$/.test(found.value)) {
    return { expression: `${stream} |~ ${JSON.stringify(`\\b${found.value}\\b`)}`, identifier: found };
  }
  return { expression: `${stream} |= ${JSON.stringify(found.value)}`, identifier: found };
}

// Dòng log của service này là JSON có Level, CallerPath, CallerFunc, TraceId, Content.
export function parseLogLine(line) {
  const text = String(line || '');
  try {
    const obj = JSON.parse(text);
    if (obj && typeof obj === 'object') {
      return { level: obj.Level || null, caller: obj.CallerPath || null,
        callerFunc: obj.CallerFunc || null, traceId: obj.TraceId || null,
        content: String(obj.Content ?? text), time: obj.Time || null };
    }
  } catch { /* không phải JSON: giữ nguyên */ }
  return { content: text };
}

export function nanoToIso(ts) {
  try { return new Date(Number(BigInt(ts) / 1000000n)).toISOString(); } catch { return null; }
}

function keychainKey() {
  if (process.platform !== 'darwin') return '';
  const result = spawnSync('/usr/bin/security',
    ['find-generic-password', '-s', 'agent-hub-bifrost', '-w'],
    { encoding: 'utf8', timeout: 3000 });
  return result.status === 0 ? result.stdout.trim() : '';
}

// Đọc phản hồi JSON hoặc SSE ("data: {...}") của MCP over HTTP.
async function readRpc(response) {
  const text = await response.text();
  const match = text.match(/^data:\s*(\{.*\})\s*$/m);
  return JSON.parse(match ? match[1] : text);
}

async function mcpCall(fetcher, url, key, body, sessionId, timeoutMs = 15_000) {
  const headers = { 'content-type': 'application/json',
    accept: 'application/json, text/event-stream', 'x-bf-vk': key };
  if (sessionId) headers['mcp-session-id'] = sessionId;
  const response = await fetcher(url, { method: 'POST', headers, body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
  if (!response.ok) throw new Error(`Bifrost trả HTTP ${response.status}`);
  return response;
}

export async function queryGrafana(report, {
  baseUrl = process.env.AGENT_HUB_BIFROST_URL || DEFAULT_URL,
  datasourceUid = process.env.AGENT_HUB_GRAFANA_UID || DEFAULT_UID,
  selector = process.env.AGENT_HUB_GRAFANA_SELECTOR,
  key = process.env.AGENT_HUB_BIFROST_VK || keychainKey(),
  fetcher = fetch,
} = {}) {
  const origin = new URL(baseUrl);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.search || origin.hash ||
      !/^[a-zA-Z0-9_-]+$/.test(datasourceUid)) {
    throw new Error('Bifrost URL hoặc data source UID không hợp lệ');
  }
  if (!key) throw new Error('Thiếu khóa Bifrost trên máy host (AGENT_HUB_BIFROST_VK hoặc Keychain agent-hub-bifrost)');
  // Không có ID thì không tra log, nhưng vẫn trả về kết quả hợp lệ để phân tích dùng các nguồn khác.
  if (!findIdentifier(report)) {
    return { source: 'Grafana Loki (qua Bifrost)', skipped: true, count: 0, services: [], callers: [], lines: [],
      reason: 'Báo cáo chưa có TraceId, cid, conversation ID hoặc request ID nên chưa tra log. Log chỉ là một nguồn; hãy phân tích bằng code, Meegle và tài liệu.' };
  }
  const { expression, identifier } = buildLogQuery(selector, report);

  const init = await mcpCall(fetcher, origin, key, { jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {},
      clientInfo: { name: 'agent-hub', version: '1.0' } } });
  const sessionId = init.headers.get('mcp-session-id') || '';
  await readRpc(init);
  await mcpCall(fetcher, origin, key, { jsonrpc: '2.0', method: 'notifications/initialized' }, sessionId);

  // Thử cửa sổ 1 giờ trước (nhanh, tránh timeout của gateway); chỉ nới ra 6 giờ khi không có dòng nào.
  // Tổng thời gian được giới hạn để không vượt timeout của nguồn phân tích (50 giây).
  const started = Date.now();
  const runWindow = async (startRfc3339, timeoutMs) => {
    const call = await mcpCall(fetcher, origin, key, { jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: TOOL, arguments: { datasourceUid, logql: expression, startRfc3339,
        limit: identifier.kind === 'trace' ? 100 : 40, direction: 'backward', format: 'compact' } } }, sessionId, timeoutMs);
    const rpc = await readRpc(call);
    if (rpc.error || rpc.result?.isError) {
      throw new Error(`Bifrost/Grafana lỗi: ${String(rpc.error?.message || rpc.result?.content?.[0]?.text || '').slice(0, 200)}`);
    }
    return { payload: JSON.parse(rpc.result?.content?.[0]?.text || '{}'), window: startRfc3339 };
  };
  let { payload, window } = await runWindow('now-1h', 30_000);
  if (!(payload.streams || []).some(stream => (stream.lines || []).length)) {
    const remaining = 45_000 - (Date.now() - started);
    if (remaining >= 10_000) ({ payload, window } = await runWindow('now-6h', remaining));
  }
  const streams = payload.streams || [];
  const entries = streams.flatMap(stream => (stream.lines || []).map(entry => {
    const parsed = parseLogLine(entry.line);
    return { time: nanoToIso(entry.timestamp), timestampNs: entry.timestamp,
      service: stream.labels?.namespace || stream.labels?.container || stream.labels?.service_name || stream.labels?.app || 'unknown',
      ...parsed, content: String(parsed.content).slice(0, 400) };
  })).sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const lines = entries.slice(0, 60);
  const callers = [];
  const seen = new Set();
  for (const entry of entries) {
    const key = `${entry.caller}|${entry.callerFunc}`;
    if (!entry.caller || !entry.callerFunc || seen.has(key)) continue;
    seen.add(key);
    callers.push({ caller: entry.caller, callerFunc: entry.callerFunc, service: entry.service });
  }
  const services = [...new Set(entries.map(entry => entry.service))];
  return { source: 'Grafana Loki (qua Bifrost)', datasourceUid, expression, window,
    identifier, count: entries.length, services, callers: callers.slice(0, 30), lines };
}

if (process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url) {
  queryGrafana(process.argv.slice(2).join(' ')).then(result =>
    process.stdout.write(`${JSON.stringify(result)}\n`)).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
