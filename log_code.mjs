import fs from 'node:fs/promises';
import path from 'node:path';

// Nối vị trí gọi trong log (CallerPath, CallerFunc) với file code trong repo đã cấu hình.
// Ví dụ CallerFunc "[cs-chat-storage-svc/internal/usecase.ConversationUsecase.X]" và
// CallerPath "conversation_automation.go:214:" → repo cs-chat-storage-svc, file
// internal/usecase/conversation_automation.go, dòng 214.

const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', '.next', 'target']);
const MAX_FILES = 80_000;
const INDEX_TTL_MS = 10 * 60_000;
const indexCache = new Map();

export function parseCaller(callerPath, callerFunc) {
  const pathMatch = String(callerPath || '').match(/([\w.-]+\.go):(\d+)/);
  const funcText = String(callerFunc || '').replace(/^\[|\]$/g, '');
  const slash = funcText.indexOf('/');
  if (!pathMatch || slash < 0) return null;
  const repo = funcText.slice(0, slash);
  const rest = funcText.slice(slash + 1);
  const dotIdx = rest.indexOf('.', rest.lastIndexOf('/') + 1);
  const pkgDir = dotIdx < 0 ? rest : rest.slice(0, dotIdx);
  const symbol = dotIdx < 0 ? '' : rest.slice(dotIdx + 1);
  const method = symbol.split('.').pop().replace(/[\]()*]/g, '');
  return { repo, pkgDir, file: pathMatch[1], line: Number(pathMatch[2]), symbol, method };
}

// Index basename → đường dẫn tương đối, cache 10 phút theo thư mục repo.
async function repoIndex(root) {
  const cached = indexCache.get(root);
  if (cached && Date.now() - cached.at < INDEX_TTL_MS) return cached.files;
  const files = new Map();
  const queue = [root];
  let seen = 0;
  while (queue.length && seen < MAX_FILES) {
    const dir = queue.shift();
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (++seen > MAX_FILES) break;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) queue.push(path.join(dir, entry.name));
      } else if (entry.name.endsWith('.go')) {
        const rel = path.relative(root, path.join(dir, entry.name)).split(path.sep).join('/');
        files.set(entry.name, [...(files.get(entry.name) || []), rel]);
      }
    }
  }
  indexCache.set(root, { at: Date.now(), files });
  return files;
}

export async function findCodeLocation(caller, repos) {
  const candidates = repos.filter(repo => repo.name === caller.repo || path.basename(repo.path) === caller.repo);
  for (const repo of candidates) {
    const index = await repoIndex(repo.path);
    const matches = index.get(caller.file) || [];
    if (!matches.length) continue;
    const best = matches.find(rel => rel.endsWith(`${caller.pkgDir}/${caller.file}`))
      || matches.find(rel => rel.includes(caller.pkgDir.split('/').pop())) || matches[0];
    return { repo: repo.name || path.basename(repo.path), root: repo.path, file: best, alternatives: matches.length };
  }
  return null;
}

export async function readSnippet(root, file, line, radius = 12) {
  const text = await fs.readFile(path.join(root, file), 'utf8');
  const lines = text.split('\n');
  const from = Math.max(1, line - radius);
  const to = Math.min(lines.length, line + radius);
  return lines.slice(from - 1, to).map((value, index) => {
    const number = from + index;
    return `${String(number).padStart(5)}${number === line ? ' >' : '  '} ${value}`;
  }).join('\n').slice(0, 2500);
}

export async function resolveCodeRefs(callers, repos, { max = 6 } = {}) {
  const refs = [];
  const seen = new Set();
  for (const item of callers) {
    const caller = parseCaller(item.caller, item.callerFunc);
    if (!caller) continue;
    const key = `${caller.repo}/${caller.pkgDir}/${caller.file}:${caller.line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (refs.length >= max) break;
    const location = await findCodeLocation(caller, repos).catch(() => null);
    if (!location) {
      refs.push({ repo: caller.repo, file: `${caller.pkgDir}/${caller.file}`, line: caller.line,
        func: caller.symbol, found: false });
      continue;
    }
    const snippet = await readSnippet(location.root, location.file, caller.line).catch(() => '');
    refs.push({ repo: location.repo, file: location.file, line: caller.line, func: caller.symbol,
      found: true, snippet });
  }
  return refs;
}

function formatTime(iso) {
  return iso ? iso.slice(11, 19) : '--:--:--';
}

// Chuyển kết quả Loki thành văn bản có thứ tự thời gian, chuỗi service và đoạn code.
export function formatLogEvidence(result, refs = []) {
  const out = [];
  out.push(`Truy vấn: ${result.expression} · ${result.count} dòng · khóa ${result.identifier?.kind || '?'}`);
  if (result.services?.length) out.push(`Service theo thời gian: ${result.services.join(' → ')}`);
  const errors = (result.lines || []).filter(line => /error|panic|warn|fail/i.test(`${line.level || ''} ${line.content}`));
  out.push(`\nDòng lỗi/cảnh báo (${Math.min(errors.length, 15)}/${errors.length}):`);
  for (const line of errors.slice(0, 15)) {
    out.push(`- ${formatTime(line.time)} [${line.service}] ${line.level || ''} ${line.caller || ''} ${line.content.slice(0, 300)}`);
  }
  out.push(`\nDòng gần nhất theo thời gian (${Math.min(result.lines?.length || 0, 25)}):`);
  for (const line of (result.lines || []).slice(0, 25)) {
    out.push(`- ${formatTime(line.time)} [${line.service}] ${line.traceId ? `trace=${line.traceId} ` : ''}${line.content.slice(0, 200)}`);
  }
  if (refs.length) {
    out.push('\nVị trí code liên quan (lấy từ CallerPath/CallerFunc của log):');
    for (const ref of refs) {
      if (!ref.found) {
        out.push(`- ${ref.repo}/${ref.file}:${ref.line} (${ref.func}) — không tìm thấy file trong repo đã cấu hình`);
        continue;
      }
      out.push(`- ${ref.repo}/${ref.file}:${ref.line} (${ref.func})\n\`\`\`\n${ref.snippet}\n\`\`\``);
    }
  }
  return out.join('\n').slice(0, 9000);
}

// Được gọi trong gatherEvidence: thay output JSON của nguồn logs bằng văn bản đã kèm code.
export async function enrichLogEvidence(item, repos) {
  if (item.kind !== 'logs' || item.status !== 'ok' || !item.raw) return item;
  let result;
  try { result = JSON.parse(item.raw); } catch { return { ...item, raw: undefined }; }
  if (!Array.isArray(result.lines)) return { ...item, raw: undefined };
  const refs = await resolveCodeRefs(result.callers || [], repos);
  const { raw, ...rest } = item;
  return { ...rest, output: formatLogEvidence(result, refs) };
}
