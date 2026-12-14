export const sourceKinds = new Set(['logs', 'errors', 'metrics', 'issues', 'docs', 'other']);

export function normalizeAnalysisSource(source) {
  if (!source || typeof source !== 'object') throw new Error('Nguồn phân tích không hợp lệ');
  const id = String(source.id || '').trim();
  const name = String(source.name || '').trim();
  const command = String(source.command || '').trim();
  const kind = String(source.kind || 'other');
  const args = source.args ?? [];
  if (!/^[a-z0-9][a-z0-9_-]{0,49}$/i.test(id)) throw new Error('ID nguồn không hợp lệ');
  if (!name || name.length > 80) throw new Error('Tên nguồn phải có 1–80 ký tự');
  if (!command || command.length > 500 || /[\r\n\0]/.test(command)) {
    throw new Error('Lệnh nguồn không hợp lệ');
  }
  if (!sourceKinds.has(kind)) throw new Error('Loại nguồn không hợp lệ');
  if (!Array.isArray(args) || args.length > 30 ||
      args.some(arg => typeof arg !== 'string' || arg.length > 2000 || arg.includes('\0'))) {
    throw new Error('Tham số CLI phải là mảng chuỗi');
  }
  const timeoutMs = Number(source.timeoutMs || 15_000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60_000) {
    throw new Error('Thời gian chờ nguồn phải từ 1–60 giây');
  }
  return { id, name, kind, command, args,
    enabled: source.enabled !== false, timeoutMs };
}

export function sourceArgs(source, context) {
  const values = {
    query: String(context.query || '').slice(0, 500),
    messageId: String(context.messageId || ''),
    chatId: String(context.chatId || ''),
    issue: String(context.issue || ''),
  };
  return source.args.map(arg => arg.replace(/\{(query|messageId|chatId|issue)\}/g,
    (_, key) => values[key]));
}

export async function collectAnalysisEvidence(sources, context, run) {
  const selected = sources.filter(source => source.enabled).slice(0, 8);
  return Promise.all(selected.map(async source => {
    try {
      const isLogs = source.kind === 'logs';
      const output = await run(source.command, sourceArgs(source, context), {
        timeout: source.timeoutMs || 15_000, maxOutput: isLogs ? 80_000 : 12_000,
      });
      // Nguồn logs giữ bản JSON đầy đủ để enrichLogEvidence đọc; bản này không đi vào prompt.
      return { id: source.id, name: source.name, kind: source.kind,
        status: 'ok', output: String(output).slice(-10_000),
        ...(isLogs ? { raw: String(output) } : {}) };
    } catch (error) {
      return { id: source.id, name: source.name, kind: source.kind,
        status: 'error', error: String(error.message || error).slice(0, 500) };
    }
  }));
}

export function evidencePrompt(evidence) {
  if (!evidence.length) return '(no external sources configured)';
  return evidence.map(item => item.status === 'ok'
    ? `## ${item.name} (${item.kind})\n${item.output || '(no results)'}`
    : `## ${item.name} (${item.kind})\nSource unavailable: ${item.error}`).join('\n\n');
}
