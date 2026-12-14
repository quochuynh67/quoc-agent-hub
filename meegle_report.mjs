// Báo cáo tuần cho chủ tài khoản: bug và task đã xử lý trên Meegle, và trạng thái hiện tại theo node.
// Dữ liệu đến từ `meegle mywork` (việc của chính người đăng nhập). Không dùng số liệu của agent hub.
const TZ_OFFSET = '+07:00';
const TYPE_LABEL = { issue: 'Bug', story: 'Task' };

export function typeLabel(key) {
  return TYPE_LABEL[key] || 'Khác';
}

// finish_time dạng "2026-10-20 07:50" theo giờ Việt Nam.
export function parseMeegleTime(value) {
  const text = value?.finish_time?.finish_time || value?.finish_time || value;
  if (!text || typeof text !== 'string') return null;
  const date = new Date(`${text.trim().replace(' ', 'T')}:00${TZ_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Link mở work item trong Lark (project.larksuite.com) để bấm là mở ngay trong Lark app.
// Cần simple_name của space (ví dụ cswellytalk), lấy từ `meegle project search`.
export function meegleItemUrl(item, spaces = {}) {
  const info = item.work_item_info || {};
  if (!item.project_key || !info.work_item_type_key || !info.work_item_id) return null;
  const space = spaces[item.project_key];
  if (!space) return `https://meegle.com/${item.project_key}/${info.work_item_type_key}/detail/${info.work_item_id}`;
  return `https://project.larksuite.com/${space}/${info.work_item_type_key}/detail/${info.work_item_id}`;
}

// Tên rút gọn của từng space trong danh sách việc (một lần gọi cho mỗi space).
export async function fetchSpaceNames(items, run) {
  const keys = [...new Set(items.map(item => item.project_key).filter(Boolean))].slice(0, 10);
  const spaces = {};
  for (const key of keys) {
    try {
      const raw = JSON.parse(await run('meegle', ['project', 'search', '--project-key', key, '--format', 'json'],
        { timeout: 30_000 }));
      const match = (raw.projects || []).find(item => item.project_key === key);
      if (match?.simple_name) spaces[key] = match.simple_name;
    } catch { /* giữ link meegle.com nếu không lấy được tên */ }
  }
  return spaces;
}

function itemLine(item, spaces = {}) {
  const info = item.work_item_info || {};
  const node = item.node_info?.node_name ? ` · ${item.node_info.node_name}` : '';
  const title = `#${info.work_item_id} ${info.work_item_name || '(không tên)'}`;
  const url = meegleItemUrl(item, spaces);
  return `- ${url ? `[${title}](${url})` : title} [${typeLabel(info.work_item_type_key)}]${node}`;
}

function groupByNode(items) {
  const groups = new Map();
  for (const item of items) {
    const node = item.node_info?.node_name || 'Chưa rõ trạng thái';
    if (!groups.has(node)) groups.set(node, []);
    groups.get(node).push(item);
  }
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
}

// Ngày theo giờ Việt Nam, dạng dd/mm/yyyy.
export function vnDate(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year}`;
}

// Commit của chính người dùng trong 7 ngày, từ các clone local. Bỏ qua commit stash tự động.
export async function fetchGitCommits(repoPaths, authors, run, now = new Date()) {
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60_000).toISOString();
  const commits = [];
  for (const repoPath of repoPaths) {
    const name = repoPath.split('/').pop();
    try {
      await run('git', ['-C', repoPath, 'fetch', '--all', '--prune', '-q'], { timeout: 90_000 });
    } catch { /* Giữ kết quả từ lần fetch trước nếu không kết nối được remote. */ }
    for (const author of authors) {
      const out = await run('git', ['-C', repoPath, 'log', '--all', `--since=${since}`,
        `--author=${author}`, '--format=%h%x09%ad%x09%s', '--date=short'], { timeout: 30_000 })
        .catch(() => '');
      for (const line of String(out).split('\n').filter(Boolean)) {
        const [hash, date, ...subject] = line.split('\t');
        const text = subject.join('\t');
        if (/^(?:WIP on|index on) /.test(text) || /^Merge /.test(text)) continue;
        commits.push({ repo: name, hash, date, subject: text });
      }
    }
  }
  return [...new Map(commits.map(item => [`${item.repo}:${item.hash}`, item])).values()];
}

export function buildWeeklyReport({ done = [], todo = [], now = new Date(), name = 'Quoc Huynh', spaces = {}, commits = null }) {
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60_000);
  const finished = done.filter(item => {
    const at = parseMeegleTime(item);
    return at && at >= weekAgo && at <= now;
  });
  const bugs = finished.filter(item => item.work_item_info?.work_item_type_key === 'issue');
  const tasks = finished.filter(item => item.work_item_info?.work_item_type_key !== 'issue');
  const open = todo;
  const lines = [`Báo cáo tuần của ${name}, từ ${vnDate(weekAgo)} -> ${vnDate(now)}.`,
    '',
    `Đã hoàn tất: ${finished.length} việc (Bug ${bugs.length}, Task ${tasks.length}).`];
  if (!finished.length) {
    const latest = done.map(item => ({ item, at: parseMeegleTime(item) }))
      .filter(entry => entry.at).sort((a, b) => b.at - a.at)[0];
    if (latest) lines.push(`Việc hoàn tất gần nhất (${latest.at.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}):`, itemLine(latest.item, spaces));
  }
  if (bugs.length) lines.push('', 'Bug đã xử lý:', ...bugs.map(item => itemLine(item, spaces)));
  if (tasks.length) lines.push('', 'Task đã hoàn tất:', ...tasks.map(item => itemLine(item, spaces)));
  if (commits) {
    lines.push('', `Commit trong tuần (GitLab): ${commits.length}.`);
    lines.push(...commits.map(item => `- ${item.repo} ${item.hash} ${item.date} ${item.subject}`));
    lines.push('Merge request: chưa kết nối được GitLab API, nên chưa đưa vào báo cáo.');
  }
  lines.push('', `Đang mở: ${open.length} việc.`);
  for (const [node, items] of groupByNode(open)) {
    lines.push(`- ${node}: ${items.length}`, ...items.map(item => itemLine(item, spaces)));
  }
  return lines.join('\n');
}

// Lấy đủ các trang của một nhóm việc (done/todo). Dừng khi hết dữ liệu hoặc đủ số trang an toàn.
export async function fetchMywork(action, run, { maxPages = 10 } = {}) {
  const items = [];
  let sessionId = null;
  for (let page = 1; page <= maxPages; page++) {
    const args = ['mywork', 'todo', '--action', action, '--page-num', String(page), '--format', 'json'];
    if (sessionId) args.push('--session-id', sessionId);
    const raw = JSON.parse(await run('meegle', args, { timeout: 60_000 }));
    if (raw.error) throw new Error(raw.error.message || 'Meegle mywork failed');
    const list = raw.list || [];
    items.push(...list);
    sessionId = raw.session_id || sessionId;
    if (!list.length || items.length >= (raw.total || 0)) break;
  }
  return items;
}

// Lịch gửi: thứ Sáu 17:00 theo giờ Việt Nam. Trả về khóa ngày khi đến giờ và chưa gửi trong ngày đó, ngược lại null.
export function weeklyDueKey(now = new Date(), { weekday = 5, hour = 17, lastKey = null } = {}) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false })
    .formatToParts(now).map(part => [part.type, part.value]));
  const dayIndex = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  if (dayIndex !== weekday || Number(parts.hour) % 24 < hour) return null;
  const key = `${parts.year}-${parts.month}-${parts.day}`;
  return key === lastKey ? null : key;
}
