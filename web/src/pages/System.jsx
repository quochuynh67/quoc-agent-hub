import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useHost } from '../host.jsx';
import { useToast } from '../components/Toast.jsx';
import { api, checkEndpoint, DEFAULT_ENDPOINT } from '../lib/api.js';
import { formatDateTime, formatTime } from '../lib/format.js';
import { Badge, Button, Empty, Field, Panel, Segmented, Switch } from '../components/ui.jsx';
import { sourceState } from '../lib/knowledge.js';

import { severityOf } from '../lib/readiness.js';

export const SECTIONS = [
  { id: 'connections', label: 'Kết nối' },
  { id: 'code', label: 'Source code' },
  { id: 'sources', label: 'Nguồn phân tích' },
  { id: 'ai', label: 'Điều phối AI' },
  { id: 'quota', label: 'Quota' },
  { id: 'automation', label: 'Tự động hóa' },
  { id: 'security', label: 'Bảo mật & lưu trữ' },
];

const KIND_LABEL = { logs: 'Logs', errors: 'Error tracking', metrics: 'Metrics', issues: 'Issues', docs: 'Tài liệu', other: 'Khác' };

// ---------- Kết nối ----------
function ConnectionsSection() {
  const { snapshot, endpoint, setEndpoint, token, setToken, connectLocal, busy, refresh } = useHost();
  const toast = useToast();
  const [draft, setDraft] = useState(endpoint);
  const connections = snapshot.connections || [];
  const requirements = snapshot.hostRequirements || [];
  const realtime = [
    ['Lark realtime', snapshot.larkRealtime, (value) => value.connected ? 'đang nghe tin mới' : 'chưa nghe'],
    // Bot fallback is a poll that runs only while realtime is down; it has no connected flag.
    ['Lark bot (dự phòng)', snapshot.botDirectFallback, (value) => value.error
      ? `lỗi: ${value.error}`
      : value.lastCheckedAt ? `kiểm tra lúc ${formatTime(value.lastCheckedAt)}` : 'chờ lượt kiểm tra đầu tiên'],
    ['Slack realtime', snapshot.slackRealtime, (value) => value.connected ? 'đang nghe' : value.error ? `lỗi: ${value.error}` : 'chưa kết nối'],
  ].filter(([, value]) => value && typeof value === 'object');
  const larkPersonal = connections.find((item) => item.id === 'lark_personal');
  const larkLoginCommand = larkPersonal?.profile
    ? `lark-cli --profile ${larkPersonal.profile} auth login`
    : 'lark-cli auth login';
  function saveEndpointValue() {
    try { setEndpoint(draft.trim()); toast('Đã lưu địa chỉ host.'); refresh({ fresh: true }); }
    catch (error) { toast(error.message, 'error'); }
  }
  return (
    <div className="stack">
      <Panel eyebrow="Máy host" title="Trạng thái kết nối" actions={
        <Button icon={RefreshCw} onClick={() => refresh({ fresh: true })} disabled={busy}>Kiểm tra lại</Button>}>
        <div className="connection-grid">
          {connections.map((item) => (
            <div key={item.id} className="connection">
              <Badge tone={item.connected ? 'ok' : 'warn'}>{item.connected ? 'Đã kết nối' : 'Cần kiểm tra'}</Badge>
              <strong>{item.name}</strong>
              <span className="muted small">{item.detail || '—'}</span>
              {item.profile && <span className="muted small">Profile: {item.profile}</span>}
              {item.appId && <span className="muted small">App ID: {item.appId}</span>}
            </div>
          ))}
          {connections.length === 0 && <Empty title="Chưa có kết nối nào" />}
        </div>
        {!larkPersonal?.connected && larkPersonal && (
          <div className="login-fix" role="status">
            <strong>Lark cá nhân cần đăng nhập lại.</strong>
            <span className="muted small">Token của tài khoản đã mất trên máy host. Chạy lệnh dưới đây trong Terminal, đăng nhập xong bấm “Kiểm tra lại”.</span>
            <div className="cli-hint">
              <code>{larkLoginCommand}</code>
              <Button variant="ghost" icon={Copy} onClick={() => navigator.clipboard?.writeText(larkLoginCommand).then(() => toast('Đã sao chép lệnh.'))}>Sao chép lệnh</Button>
            </div>
          </div>
        )}
        {realtime.length > 0 && (
          <ul className="plain-list small">
            {realtime.map(([name, value, describe]) => (
              <li key={name}>{name}: {value.enabled === false ? 'tắt' : describe(value)}</li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel eyebrow="Sẵn sàng vận hành" title="Công cụ và điều kiện" description="Mục bắt buộc phải xong để Agent Hub chạy đầy đủ. Mục tùy chọn bật khi cần.">
        <ul className="requirements">
          {requirements.map((item) => (
            <li key={item.id || item.name} className={item.status === 'ready' ? 'ready' : item.required ? 'missing' : 'optional'}>
              <div>
                <strong>{item.name}</strong>
                <Badge tone={item.status === 'ready' ? 'ok' : item.required ? 'warn' : 'muted'}>
                  {item.status === 'ready' ? 'Sẵn sàng' : item.required ? 'Bắt buộc' : 'Tùy chọn'}
                </Badge>
                <p className="muted small">{item.detail || ''}</p>
                {item.status !== 'ready' && item.hint && <p className="warn small">{item.hint}</p>}
              </div>
              {String(item.url || '').startsWith('https://') && (
                <a className="link" href={item.url} target="_blank" rel="noreferrer">Cài đặt <ExternalLink size={13} aria-hidden="true" /></a>
              )}
            </li>
          ))}
          {requirements.length === 0 && <Empty title="Chưa có dữ liệu điều kiện" />}
        </ul>
      </Panel>

      <Panel eyebrow="Nâng cao" title="Địa chỉ và token của host" description="Dùng khi Agent Hub chạy trên máy khác. Trên máy này, dùng nút kết nối tự động.">
        <div className="grid-2">
          <Field label="URL host" htmlFor="endpoint" hint={`Mặc định: ${DEFAULT_ENDPOINT}. Máy khác phải dùng HTTPS.`}>
            <input id="endpoint" value={draft} onChange={(event) => setDraft(event.target.value)} />
          </Field>
          <Field label="Access token" htmlFor="token" hint="Token chỉ lưu trong phiên trình duyệt này.">
            <input id="token" type="password" value={token} onChange={(event) => setToken(event.target.value.trim())} autoComplete="off" />
          </Field>
        </div>
        <div className="row-actions">
          <Button variant="primary" onClick={saveEndpointValue} disabled={busy}>Lưu và làm mới</Button>
          <Button icon={RefreshCw} onClick={connectLocal} disabled={busy}>Kết nối máy này</Button>
        </div>
      </Panel>
    </div>
  );
}

// ---------- Source code ----------
const PULL_OPTIONS = [
  { value: 30, label: '30 phút' }, { value: 60, label: '1 giờ' },
  { value: 360, label: '6 giờ' }, { value: 1440, label: '1 ngày' },
];

// Shows the identity commits will carry; a missing name or email is flagged, not hidden.
function GitUser({ user }) {
  if (user?.name && user?.email) {
    return <span className="small git-user">Git: {user.name} &lt;{user.email}&gt;</span>;
  }
  return (
    <span className="small warn git-user">
      Chưa có {[!user?.name && 'user.name', !user?.email && 'user.email'].filter(Boolean).join(' và ')} · commit sẽ lỗi hoặc dùng tên sai
    </span>
  );
}

function pullStatusText(result) {
  if (!result) return null;
  if (result.refresh?.status === 'updated') return { tone: 'ok', text: 'Đã cập nhật' };
  if (result.refresh?.status === 'up_to_date') return { tone: 'ok', text: 'Đã mới nhất' };
  if (result.refresh?.status === 'skipped') return { tone: 'warn', text: result.refresh.reason || 'Bỏ qua' };
  return null;
}

function CodeSection() {
  const { snapshot, run, call, busy } = useHost();
  const workspace = snapshot.workspace || {};
  const autoPull = workspace.autoPull || snapshot.autoPull || { enabled: false, intervalMinutes: 60 };
  const lastPull = workspace.lastPull || snapshot.repoPull || { results: [] };
  const pullByPath = Object.fromEntries((lastPull.results || []).map((item) => [item.path, item]));
  const [root, setRoot] = useState(workspace.root || '');
  const [discovered, setDiscovered] = useState(null);
  const [selected, setSelected] = useState(() => new Set((workspace.repos || []).map((repo) => repo.path)));
  const [gitName, setGitName] = useState('');
  const [gitUrl, setGitUrl] = useState('');
  const [dirty, setDirty] = useState(false);
  const githubReady = workspace.githubAuthenticated === true;
  const hasGitHub = [...(workspace.repos || []), ...(workspace.configuredRepos || [])].some((repo) => repo?.github);

  async function scan() {
    await run(async () => {
      const found = await call('/api/workspace/scan', { root: root.trim() });
      const repos = found.repos || [];
      setDiscovered(repos);
      setSelected((current) => new Set([...current].filter((path) => repos.some((repo) => repo.path === path))));
      setDirty(false);
      return repos;
    }, { success: (repos) => `Tìm thấy ${repos.length} repo.` });
  }

  async function save() {
    await run(async () => {
      await call('/api/workspace', { root: root.trim(), selectedPaths: [...selected] });
      setDiscovered(null);
    }, { success: 'Đã lưu danh sách repo được phép đọc.' });
  }

  return (
    <div className="stack">
      <Panel eyebrow="Repo local" title="Repo được phép phân tích" description="Nhập thư mục trên máy host chứa các repo. Agent chỉ đọc repo đã chọn và lưu tại đây.">
        <div className="search-row">
          <Field label="Thư mục chứa repo" htmlFor="repo-root">
            <input id="repo-root" value={root} placeholder="/path/to/projects"
              onChange={(event) => { setRoot(event.target.value); setDirty(true); setDiscovered(null); }} />
          </Field>
          <Button icon={RefreshCw} onClick={scan} disabled={busy || !root.trim()}>Quét repo</Button>
        </div>
        {hasGitHub && (
          <p className="small"><Badge tone={githubReady ? 'ok' : 'warn'}>{githubReady ? 'GitHub CLI đã xác thực' : 'GitHub CLI chưa xác thực'}</Badge>
            {!githubReady && <span className="muted"> Repo local vẫn phân tích được. Để đọc issue GitHub, chạy <code>gh auth login -h github.com</code> trên máy host.</span>}
          </p>
        )}
        {discovered && discovered.length === 0 && <p className="muted small">Không tìm thấy repo Git trong thư mục này hoặc ba cấp con.</p>}
        {discovered && discovered.length > 0 && (
          <ul className="repo-list">
            {discovered.map((repo) => (
              <li key={repo.path}>
                <label className="check">
                  <input type="checkbox" checked={selected.has(repo.path)} onChange={(event) => {
                    setSelected((current) => {
                      const next = new Set(current);
                      if (event.target.checked) next.add(repo.path); else next.delete(repo.path);
                      return next;
                    });
                    setDirty(true);
                  }} />
                  <span>
                    <strong>{repo.name}</strong>
                    <span className="muted small"> · nhánh {repo.branch || 'không rõ'}{repo.github ? ` · GitHub ${repo.github}` : ''}</span>
                    <span className="muted small path">{repo.path}</span>
                    <GitUser user={repo.gitUser} />
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {!discovered && (workspace.repos || []).length > 0 && (
          <ul className="repo-list">
            {(workspace.repos || []).map((repo) => {
              const status = pullStatusText(pullByPath[repo.path]);
              return (
                <li key={repo.path}>
                  <span><strong>{repo.name}</strong><span className="muted small"> · nhánh {repo.branch || 'không rõ'}</span>
                    <span className="muted small path">{repo.path}</span>
                    <GitUser user={repo.gitUser} />
                    {status && <Badge tone={status.tone}>{status.text}</Badge>}
                  </span>
                  <Button icon={RefreshCw} disabled={busy || lastPull.running}
                    onClick={() => run(() => call('/api/repos/pull', { path: repo.path }), { success: `Đã pull ${repo.name}.` })}>
                    Pull
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="row-actions">
          <Button variant="primary" onClick={save} disabled={busy || !discovered || !dirty}>Lưu repo được phép đọc</Button>
        </div>
      </Panel>

      <Panel eyebrow="Đồng bộ" title="Tự pull repo" description="Pull chỉ đưa repo tiến lên theo remote (fast-forward). Repo đang có thay đổi chưa commit sẽ được bỏ qua, không bị ghi đè.">
        <div className="pull-controls">
          <Switch label={autoPull.enabled ? 'Đang tự pull' : 'Tắt tự pull'} checked={autoPull.enabled} disabled={busy || (workspace.repos || []).length === 0}
            description="Kiểm tra mỗi phút, pull khi đủ chu kỳ."
            onChange={(value) => run(() => call('/api/repos/auto-pull', { enabled: value, intervalMinutes: autoPull.intervalMinutes }), { success: value ? 'Đã bật tự pull.' : 'Đã tắt tự pull.' })} />
          <Field label="Chu kỳ" htmlFor="pull-interval">
            <Segmented label="Chu kỳ tự pull" disabled={busy || !autoPull.enabled}
              options={PULL_OPTIONS} value={autoPull.intervalMinutes}
              onChange={(value) => run(() => call('/api/repos/auto-pull', { enabled: autoPull.enabled, intervalMinutes: Number(value) }), { success: 'Đã đổi chu kỳ.' })} />
          </Field>
          <Button variant="primary" icon={RefreshCw} disabled={busy || lastPull.running || (workspace.repos || []).length === 0}
            onClick={() => run(() => call('/api/repos/pull', {}), { success: (result) => `Đã pull: ${result.counts?.updated || 0} cập nhật, ${result.counts?.skipped || 0} bỏ qua.` })}>
            {lastPull.running ? 'Đang pull…' : 'Pull tất cả ngay'}
          </Button>
        </div>
        <p className="muted small">
          {lastPull.lastRunAt ? `Lần pull gần nhất: ${formatDateTime(lastPull.lastRunAt)}` : 'Chưa pull lần nào từ khi host khởi động.'}
        </p>
      </Panel>

      <Panel eyebrow="Repo GitLab" title="Repo khi không có bản local" description="Agent dùng bản local trước. Nếu chưa có, host clone repo GitLab đã cho phép bằng phiên Git trên máy.">
        {!workspace.gitlabIssuesConfigured && (
          <p className="muted small">Để đọc GitLab issue, đặt gitlabIssues.host và AGENT_HUB_GITLAB_TOKEN trên máy host.</p>
        )}
        <ul className="repo-list">
          {(workspace.gitlabRepos || []).map((repo) => (
            <li key={repo.remoteKey}>
              <span><strong>{repo.name}</strong><span className="muted small path">{repo.remote}</span></span>
              <Button variant="ghost" icon={X} aria-label={`Bỏ quyền đọc ${repo.name}`}
                onClick={() => run(() => call('/api/gitlab-repos', { action: 'remove', remoteKey: repo.remoteKey }), { success: 'Đã bỏ quyền đọc repo.' })}
                disabled={busy} />
            </li>
          ))}
        </ul>
        <div className="grid-2">
          <Field label="Tên repo" htmlFor="gl-name"><input id="gl-name" value={gitName} onChange={(event) => setGitName(event.target.value)} placeholder="cs-backend" /></Field>
          <Field label="GitLab clone URL" htmlFor="gl-url"><input id="gl-url" value={gitUrl} onChange={(event) => setGitUrl(event.target.value)} placeholder="git@git.example.org:group/project.git" /></Field>
        </div>
        <div className="row-actions">
          <Button variant="primary" icon={Plus} disabled={busy || !gitName.trim() || !gitUrl.trim()}
            onClick={() => run(async () => {
              await call('/api/gitlab-repos', { action: 'add', repo: { name: gitName.trim(), remote: gitUrl.trim() } });
              setGitName(''); setGitUrl('');
            }, { success: 'Đã cho phép đọc repo GitLab.' })}>
            Cho phép repo GitLab
          </Button>
        </div>
      </Panel>
    </div>
  );
}

// ---------- Nguồn phân tích ----------
function SourcesSection() {
  const { snapshot, run, call, busy } = useHost();
  const sources = snapshot.analysisSources || [];
  const [query, setQuery] = useState('recent errors');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('logs');
  const [command, setCommand] = useState('');
  const [argsText, setArgsText] = useState('["{query}"]');
  const [argsError, setArgsError] = useState('');

  function parseArgs() {
    try {
      const parsed = JSON.parse(argsText.trim());
      if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) throw new Error('Tham số CLI phải là mảng JSON các chuỗi.');
      setArgsError('');
      return parsed;
    } catch (error) {
      setArgsError(error.message);
      return null;
    }
  }

  return (
    <div className="stack">
      <Panel eyebrow="Logs, issue và tài liệu" title="Nguồn CLI" description="Nối CLI hoặc script đã có trên host. Agent nhận kết quả cùng source code khi điều tra bug hoặc trả lời câu hỏi.">
        {sources.length === 0 && <Empty title="Chưa có nguồn ngoài repo">Thêm một nguồn bên dưới, ví dụ truy vấn Grafana hoặc Sentry.</Empty>}
        <ul className="source-list">
          {sources.map((source) => {
            const state = sourceState(source);
            return (
              <li key={source.id} className={`source ${state}`}>
                <div className="source-main">
                  <strong>{source.name}</strong>
                  <Badge>{KIND_LABEL[source.kind] || source.kind}</Badge>
                  <code className="muted small">{source.command} {(source.args || []).join(' ')}</code>
                  {source.lastCheck && (
                    <span className={`small ${source.lastCheck.status === 'ok' ? 'ok' : 'warn'}`}>
                      {source.lastCheck.status === 'ok' ? 'Kiểm tra thành công' : `Lỗi: ${source.lastCheck.error || ''}`}
                    </span>
                  )}
                </div>
                <div className="source-actions">
                  <Switch checked={source.enabled === true} disabled={busy}
                    onChange={(value) => run(() => call('/api/analysis-sources', { action: 'set-enabled', id: source.id, enabled: value }), { success: value ? 'Đã bật nguồn.' : 'Đã tắt nguồn.' })}
                    label={source.enabled ? 'Đang bật' : 'Đang tắt'} />
                  <Button disabled={busy} onClick={() => run(() => call('/api/analysis-sources/check', { id: source.id, query: query.trim() }), { success: `Đã kiểm tra ${source.name}.` })}>Kiểm tra</Button>
                  <Button variant="ghost" icon={Trash2} aria-label={`Xóa ${source.name}`} disabled={busy}
                    onClick={() => { if (window.confirm(`Xóa nguồn “${source.name}”?`)) run(() => call('/api/analysis-sources', { action: 'remove', id: source.id }), { success: 'Đã xóa nguồn.' }); }} />
                </div>
              </li>
            );
          })}
        </ul>
        <Field label="Truy vấn dùng khi kiểm tra" htmlFor="check-query" hint="Ví dụ: recent errors, service-name">
          <input id="check-query" value={query} onChange={(event) => setQuery(event.target.value)} />
        </Field>
      </Panel>

      <Panel eyebrow="Thêm nguồn" title="Nối một CLI mới" description="Lệnh chạy trên máy host. Dùng {query} trong tham số để truyền truy vấn vào.">
        <div className="grid-2">
          <Field label="Tên nguồn" htmlFor="src-name"><input id="src-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Sentry" /></Field>
          <Field label="Loại" htmlFor="src-kind">
            <select id="src-kind" value={kind} onChange={(event) => setKind(event.target.value)}>
              {Object.entries(KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Lệnh" htmlFor="src-command"><input id="src-command" value={command} onChange={(event) => setCommand(event.target.value)} placeholder="/usr/local/bin/sentry-cli" /></Field>
          <Field label="Tham số (mảng JSON)" htmlFor="src-args" hint={argsError || 'Ví dụ: ["issues", "list", "{query}"]'}>
            <input id="src-args" value={argsText} onChange={(event) => { setArgsText(event.target.value); setArgsError(''); }} aria-invalid={Boolean(argsError)} />
          </Field>
        </div>
        <div className="row-actions">
          <Button variant="primary" icon={Plus} disabled={busy || !name.trim() || !command.trim()}
            onClick={() => {
              const args = parseArgs();
              if (!args) return;
              run(async () => {
                await call('/api/analysis-sources', { action: 'add', source: { name: name.trim(), kind, command: command.trim(), args, enabled: true } });
                setName(''); setCommand(''); setArgsText('["{query}"]');
              }, { success: 'Đã thêm nguồn.' });
            }}>
            Lưu nguồn phân tích
          </Button>
        </div>
      </Panel>
    </div>
  );
}

// ---------- Điều phối AI ----------
const CLI_STATUS = { ready: 'Sẵn sàng', installed: 'Đã cài', auth_required: 'Cần đăng nhập', missing: 'Chưa cài' };

const PINNABLE_TASKS = [
  { id: 'chat_task', label: 'Trợ lý chat (phân tích & soạn trả lời)' },
  { id: 'thread_task', label: 'Trả lời trong thread khi tag bot' },
  { id: 'direct_draft', label: 'Soạn tin nhắn riêng' },
  { id: 'group_document', label: 'Tóm tắt tài liệu nhóm' },
  { id: 'document_delivery', label: 'Tóm tắt tài liệu gửi đi' },
  { id: 'contact_profile', label: 'Tra cứu contact' },
  { id: 'draft', label: 'Soạn trả lời thread' },
  { id: 'analyze', label: 'Phân tích tin nhắn' },
  { id: 'chat', label: 'Bot ping' },
];
const MODEL_SUGGESTIONS = ['haiku', 'sonnet', 'opus', 'claude-haiku-4-5-20251001'];

function ModelInput({ id, label, value, onChange, disabled }) {
  return <Field label={label} htmlFor={id} hint="Nhập alias hoặc ID model mà CLI của host hỗ trợ; nhập default để dùng cấu hình CLI.">
    <input id={id} type="text" value={value} onChange={(event) => onChange(event.target.value)}
      disabled={disabled} list={id.includes('codex') ? 'codex-model-suggestions' : 'claude-model-suggestions'} spellCheck="false" autoCapitalize="off"
      maxLength={120} aria-label={label} placeholder="Ví dụ: claude-haiku-4-5-20251001" />
  </Field>;
}
const TASK_CLI_OPTIONS = [
  { value: 'auto', label: 'Tự động' },
  { value: 'claude', label: 'Claude' },
  { value: 'codex', label: 'Codex' },
];

const isReady = (item) => ['ready', 'installed'].includes(item.status);

function fromPolicy(policy) {
  return {
    codingPrimary: policy.codingPrimary || 'claude',
    larkCuliProvider: policy.larkCuliProvider || 'claude',
    larkCuliModel: policy.larkCuliModel || 'haiku',
    fullstackModel: policy.fullstackModel || 'opus',
    larkCuliCodexModel: policy.larkCuliCodexModel || 'default',
    fullstackCodexModel: policy.fullstackCodexModel || 'default',
    reviewers: policy.reviewers || [],
    reviewCount: policy.reviewCount || 2,
    maxRounds: policy.maxRounds || 2,
    reviewReplies: policy.reviewReplies === true,
    reviewFixes: policy.reviewFixes === true,
    taskModels: policy.taskModels || {},
    allowSelfReview: policy.allowSelfReview === true,
  };
}

function policyKey(policy) {
  return JSON.stringify([policy.codingPrimary, policy.larkCuliProvider,
    policy.larkCuliModel, policy.fullstackModel, policy.larkCuliCodexModel, policy.fullstackCodexModel,
    [...(policy.reviewers || [])], policy.reviewCount,
    policy.maxRounds, policy.reviewReplies === true, policy.reviewFixes === true, policy.taskModels || {},
    policy.allowSelfReview === true]);
}

function AiSection() {
  const { snapshot, run, call, busy } = useHost();
  const toast = useToast();
  const clis = snapshot.cli || [];
  const policy = snapshot.modelPolicy || {};
  const roles = snapshot.roles || null;
  const byId = Object.fromEntries(clis.map((item) => [item.id, item]));
  const nameOf = (id) => byId[id]?.name || id;
  const serverKey = policyKey(policy);
  const [draft, setDraft] = useState(() => fromPolicy(policy));
  const [dirty, setDirty] = useState(false);

  // Adopt the server's policy whenever it changes and the user has no unsaved edits.
  useEffect(() => {
    if (dirty) return;
    setDraft(fromPolicy(policy));
  }, [serverKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const edit = (patch) => { setDraft((current) => ({ ...current, ...patch })); setDirty(true); };
  const codingOptions = clis.filter((item) => item.codingCapable)
    .map((item) => ({ value: item.id, label: item.name }));
  const anyCheck = draft.reviewReplies || draft.reviewFixes;

  // Warnings describe the saved team as it is running now.
  const warnings = [];
  if (roles?.degraded) {
    warnings.push(`${nameOf(policy.codingPrimary)} chưa sẵn sàng, nên ${nameOf(roles.coder)} đang viết code thay.`);
  }
  if (roles && anyCheck && roles.reviewers.length === 0) {
    warnings.push('Chưa có CLI kiểm chứng nào sẵn sàng. Việc sẽ bị chặn cho tới khi có ít nhất một CLI.');
  } else if (roles && anyCheck && roles.reviewers.length < roles.target) {
    warnings.push(`Mới có ${roles.reviewers.length}/${roles.target} người kiểm chứng sẵn sàng. Hệ thống sẽ tự thêm khi CLI khác sẵn sàng.`);
  }

  function setCoder(id) {
    edit({ codingPrimary: id, reviewers: draft.reviewers.filter((reviewer) => reviewer !== id) });
  }

  function toggleReviewer(id) {
    const on = draft.reviewers.includes(id);
    const next = on ? draft.reviewers.filter((reviewer) => reviewer !== id) : [...draft.reviewers, id];
    edit({ reviewers: next.filter((reviewer) => reviewer !== draft.codingPrimary).slice(0, 3) });
  }

  function discard() {
    setDirty(false);
    setDraft(fromPolicy(policy));
  }

  async function save() {
    await run(async () => {
      await call('/api/model-policy', { ...draft });
      setDirty(false);
    }, { success: 'Đã lưu điều phối AI.' });
  }

  // Làm mới một CLI: xóa trạng thái hạn mức cũ rồi kiểm tra lại trực tiếp.
  async function refreshCli(id) {
    await run(async () => {
      const result = await call('/api/cli-status/refresh', { id }, { timeout: 90000 });
      const name = nameOf(id);
      if (result.limited) {
        toast(`${name} vẫn báo hạn mức: ${result.limited.detail || ''}`, 'error');
      } else if (result.cli?.reviewProbe?.status === 'error') {
        toast(`${name} chưa sẵn sàng: ${result.cli.reviewProbe.detail || ''}`, 'error');
      } else {
        toast(`${name} đã sẵn sàng.`, 'ok');
      }
    });
  }

  async function probe(id) {
    await run(async () => {
      const result = await call('/api/model-policy/probe', { id }, { timeout: 60000 });
      const probeResult = result.probe || {};
      const name = nameOf(id);
      toast(probeResult.status === 'ready'
        ? `${name} đã trả lời thành công.`
        : `${name} chưa sẵn sàng: ${probeResult.detail || ''}`,
      probeResult.status === 'ready' ? 'ok' : 'error');
    });
  }

  const roleOf = (id) => {
    if (roles?.coder === id) return 'Viết code';
    if (roles?.reviewers?.includes(id)) return 'Kiểm chứng';
    return null;
  };

  return (
    <div className="stack">
      <Panel eyebrow="Đội đang làm việc" title="Phân vai hiện tại"
        description="Hệ thống tự phân vai theo CLI đang sẵn sàng. Khi một CLI bị gỡ hoặc hết quota, việc sẽ chuyển sang CLI còn lại.">
        <div className="grid-2">
          <div className="stack-tight">
            <span className="eyebrow">Viết code</span>
            <strong>{roles ? nameOf(roles.coder) : '—'}</strong>
            {roles?.degraded && <span className="small warn">Đang dùng dự phòng</span>}
          </div>
          <div className="stack-tight">
            <span className="eyebrow">Kiểm chứng độc lập</span>
            <strong>{roles?.reviewers?.length ? roles.reviewers.map(nameOf).join(' · ') : 'Chưa có CLI sẵn sàng'}</strong>
            {roles && <span className="small muted">{roles.reviewers.length}/{roles.target} người kiểm chứng</span>}
          </div>
        </div>
        {warnings.length > 0 && (
          <ul className="warn-box" role="status">
            {warnings.map((text) => <li key={text}>{text}</li>)}
          </ul>
        )}
      </Panel>

      <datalist id="claude-model-suggestions">
        {MODEL_SUGGESTIONS.map((model) => <option key={model} value={model} />)}
        <option value="default" />
      </datalist>
      <datalist id="codex-model-suggestions"><option value="default" /></datalist>
      <Panel eyebrow="1 · Agent thực hiện" title="Chọn CLI và model cho từng agent"
        description="Mỗi agent có CLI chính và tên model riêng cho Claude/Codex. Nếu chuyển sang CLI dự phòng, hệ thống dùng tên model của CLI đó.">
        <div className="ai-agent-grid">
          <section className="ai-agent-card" aria-label="Lark Culi">
            <div><span className="eyebrow">Lark · liên hệ · tin nhắn</span><h3>Lark Culi</h3>
              <p className="muted small">Đọc ngữ cảnh Lark, tra contact và soạn phản hồi.</p></div>
            <Field label="CLI chính" hint="Khi CLI này không sẵn sàng, hệ thống thử CLI còn lại.">
              <Segmented label="Lark Culi CLI" disabled={busy} options={codingOptions}
                value={draft.larkCuliProvider} onChange={(value) => edit({ larkCuliProvider: value })} />
            </Field>
            <ModelInput id="lark-claude-model" label="Tên model Claude" value={draft.larkCuliModel}
              disabled={busy} onChange={(value) => edit({ larkCuliModel: value })} />
            <ModelInput id="lark-codex-model" label="Tên model Codex" value={draft.larkCuliCodexModel}
              disabled={busy} onChange={(value) => edit({ larkCuliCodexModel: value })} />
          </section>
          <section className="ai-agent-card" aria-label="Fullstack Developer">
            <div><span className="eyebrow">Code · bug · hệ thống</span><h3>Fullstack Developer</h3>
              <p className="muted small">Điều tra vấn đề, sửa code và kiểm chứng kết quả.</p></div>
            <Field label="CLI chính" hint="Khi CLI này không sẵn sàng, hệ thống thử CLI còn lại.">
              <Segmented label="Fullstack Developer CLI" disabled={busy} options={codingOptions}
                value={draft.codingPrimary} onChange={(value) => setCoder(value)} />
            </Field>
            <ModelInput id="fullstack-claude-model" label="Tên model Claude" value={draft.fullstackModel}
              disabled={busy} onChange={(value) => edit({ fullstackModel: value })} />
            <ModelInput id="fullstack-codex-model" label="Tên model Codex" value={draft.fullstackCodexModel}
              disabled={busy} onChange={(value) => edit({ fullstackCodexModel: value })} />
          </section>
        </div>
        <p className="muted small">Ví dụ Claude: <code>haiku</code>, <code>claude-haiku-4-5-20251001</code>, <code>opus</code>. Với Codex, nhập đúng ID mà CLI hỗ trợ. Lưu cấu hình chỉ áp dụng cho job mới.</p>
      </Panel>

      <details className="ai-review-settings">
        <summary>2 · Kiểm chứng và vòng sửa <span className="muted small">{draft.reviewReplies || draft.reviewFixes ? 'Đang bật' : 'Đang tắt'}</span></summary>
        <Panel eyebrow="Kiểm chứng" title="Cách kiểm tra kết quả"
          description="Tùy chọn cho tác vụ cần kiểm chứng; không ảnh hưởng model đã chọn cho hai agent.">
          <div className="grid-2">
            <Switch label="Kiểm chứng trước khi trả lời" description="Áp dụng cho bản nháp, câu trả lời và tự trả lời trên Lark."
              checked={draft.reviewReplies} disabled={busy} onChange={(value) => edit({ reviewReplies: value })} />
            <Switch label="Kiểm chứng bản vá bug" description="Đọc diff và kết quả test, yêu cầu sửa nếu có vấn đề."
              checked={draft.reviewFixes} disabled={busy} onChange={(value) => edit({ reviewFixes: value })} />
          </div>
          <div className="grid-2">
            <Field label="Số CLI kiểm chứng" hint="Hệ thống bổ sung CLI sẵn sàng khi danh sách ưu tiên không đủ.">
              <Segmented label="Số người kiểm chứng" disabled={busy}
                options={[1, 2, 3].map((count) => ({ value: count, label: `${count} CLI` }))}
                value={draft.reviewCount} onChange={(value) => edit({ reviewCount: Number(value) })} />
            </Field>
            <Field label="Số vòng sửa tối đa" hint="Mỗi vòng: góp ý, sửa và kiểm tra lại.">
              <Segmented label="Số vòng sửa" disabled={busy}
                options={[1, 2, 3].map((count) => ({ value: count, label: `${count} vòng` }))}
                value={draft.maxRounds} onChange={(value) => edit({ maxRounds: Number(value) })} />
            </Field>
          </div>
          <Field label="CLI kiểm chứng ưu tiên" hint={`Đã chọn ${draft.reviewers.length}/3. Để trống để hệ thống tự chọn.`}>
            <div className="row-actions" role="group" aria-label="Người kiểm chứng ưu tiên">
              {clis.filter((item) => item.reviewerCapable).map((item) => {
                const selected = draft.reviewers.includes(item.id);
                const blocked = item.id === draft.codingPrimary || (!selected && draft.reviewers.length >= 3);
                return <Button key={item.id} variant={selected ? 'primary' : 'ghost'}
                  aria-pressed={selected} disabled={busy || blocked} onClick={() => toggleReviewer(item.id)}>
                  {item.name}{!isReady(item) ? ' (chưa sẵn sàng)' : ''}
                </Button>;
              })}
            </div>
          </Field>
          <Switch label="Cho phép tự kiểm khi không còn CLI nào khác"
            description="Kết quả sẽ được đánh dấu là tự kiểm."
            checked={draft.allowSelfReview} disabled={busy} onChange={(value) => edit({ allowSelfReview: value })} />
        </Panel>
      </details>

      <Panel eyebrow="CLI trên host" title="Các CLI AI"
        description={`${clis.length} CLI đã nhận diện. Vai trò được phân tự động theo tình trạng sẵn sàng.`}
        actions={<Button icon={RefreshCw} disabled={busy} onClick={() => run(() => call('/api/cli-status?refresh=1'), { success: 'Đã kiểm tra lại CLI.' })}>Kiểm tra lại</Button>}>
        <div className="cli-grid">
          {clis.map((item) => {
            const role = roleOf(item.id);
            const hint = item.status === 'missing' ? item.installHint : item.status === 'auth_required' ? item.authHint : '';
            return (
              <article key={item.id} className={`cli-card ${role ? 'is-reviewer' : ''}`}>
                <header className="cli-card-head">
                  <div>
                    <strong>{item.name}</strong>
                    <code className="muted small">{item.command}</code>
                  </div>
                  <Badge tone={isReady(item) ? 'ok' : 'warn'}>{CLI_STATUS[item.status] || 'Lỗi kiểm tra'}</Badge>
                </header>
                {item.version && <span className="muted small">{item.version}</span>}
                {role && <span className="small">Vai trò hiện tại: <strong>{role}</strong></span>}
                {item.reviewProbe && (
                  <p className={`small ${item.reviewProbe.status === 'ready' ? 'ok' : 'warn'}`}>
                    Thử chạy: {item.reviewProbe.status === 'ready' ? 'đạt' : item.reviewProbe.detail || 'lỗi'}
                  </p>
                )}
                <div className="cli-card-foot">
                  <Button variant="ghost" icon={RefreshCw} disabled={busy} onClick={() => refreshCli(item.id)}>Làm mới</Button>
                  {item.reviewerCapable && (
                    <Button variant="ghost" disabled={busy || !isReady(item)} onClick={() => probe(item.id)}>Thử chạy</Button>
                  )}
                  {hint && (
                    <Button variant="ghost" icon={Copy} onClick={() => navigator.clipboard?.writeText(hint).then(() => toast('Đã sao chép lệnh.'))}>Sao chép lệnh cài/đăng nhập</Button>
                  )}
                  {String(item.installUrl || '').startsWith('https://') && (
                    <a className="link" href={item.installUrl} target="_blank" rel="noreferrer">Hướng dẫn <ExternalLink size={13} aria-hidden="true" /></a>
                  )}
                </div>
              </article>
            );
          })}
          {clis.length === 0 && <Empty title="Chưa nhận diện được CLI nào" />}
        </div>
      </Panel>

      <details className="advanced-settings">
        <summary>Nâng cao: model cố định cho từng tác vụ</summary>
        <Panel eyebrow="Tác vụ khác" title="Model cố định cho tác vụ không viết code"
          description="Mặc định “Tự động” theo đội AI ở trên. Chọn Claude hoặc Codex để tác vụ luôn chạy trên model đó; nếu model đó hết quota, tác vụ sẽ lỗi thay vì chuyển sang model khác.">
          <div className="stack-tight">
            {PINNABLE_TASKS.map((task) => {
              const value = draft.taskModels?.[task.id] || 'auto';
              return (
                <Field key={task.id} label={task.label}>
                  <Segmented label={task.label} disabled={busy} options={TASK_CLI_OPTIONS} value={value}
                    onChange={(next) => edit({ taskModels: { ...(draft.taskModels || {}), [task.id]: next } })} />
                </Field>
              );
            })}
          </div>
        </Panel>
      </details>

      {dirty && (
        <div className="savebar" role="region" aria-label="Lưu thay đổi điều phối">
          <span className="small">Có thay đổi chưa lưu.</span>
          <div className="row-actions">
            <Button variant="ghost" onClick={discard} disabled={busy}>Hủy thay đổi</Button>
            <Button variant="primary" onClick={save} disabled={busy}>Lưu điều phối</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Quota ----------
const QUOTA_CATEGORY = { work: 'Tin nhắn', model: 'AI CLI', repository: 'GitLab', logs: 'Log / metric', errors: 'Log / metric', metrics: 'Log / metric' };
const QUOTA_STATE = { limited: 'Đã chạm hạn mức', measured: 'Có số liệu', disabled: 'Đã tắt', unavailable: 'Chưa khả dụng' };

function SecuritySection() {
  const { endpoint, token } = useHost();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function load() {
    setLoading(true);
    setError('');
    try {
      setInfo(await api(endpoint, token, '/api/storage'));
    } catch (failure) {
      setError(String(failure.message || failure));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { if (token) load(); }, [token, endpoint]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <Panel eyebrow="Bảo mật" title="Bảo mật & lưu trữ"><p className="warn">{error}</p></Panel>;
  if (!info) return <Panel eyebrow="Bảo mật" title="Bảo mật & lưu trữ"><p className="muted">Đang tải…</p></Panel>;
  return (
    <>
      <Panel eyebrow="Bảo mật" title="Key và token được lưu ở đâu" description="Trang này chỉ cho biết vị trí và đã đặt hay chưa. Giá trị key không bao giờ được hiển thị."
        actions={<Button icon={RefreshCw} disabled={loading} onClick={load}>Tải lại</Button>}>
        <ul className="secret-list">
          {info.secrets.map((item) => (
            <li key={item.name}>
              <div>
                <strong>{item.name}</strong>
                <p className="muted small">{item.where}</p>
                <p className="muted small">{item.risk}</p>
              </div>
              {item.configured === null
                ? <Badge>Xem mục Kết nối</Badge>
                : <Badge tone={item.configured ? 'ok' : 'warn'}>{item.configured ? 'Đã đặt' : 'Chưa đặt'}</Badge>}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel eyebrow="Dữ liệu" title="Dữ liệu local" description={info.database}>
        <p className="small"><strong>Thư mục:</strong> <code>{info.dataDir}</code></p>
        <ul className="secret-list">
          {info.files.map((file) => (
            <li key={file.name}>
              <div>
                <strong>{file.name}</strong>
                <p className="muted small"><code>{file.path}</code></p>
                <p className="muted small">{file.note}</p>
              </div>
              <Badge tone={file.exists ? 'ok' : undefined}>{file.exists ? `${(file.sizeBytes / 1024).toFixed(1)} KB` : 'Chưa có'}</Badge>
            </li>
          ))}
        </ul>
        <ul className="muted small">
          {info.notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      </Panel>
    </>
  );
}

function QuotaSection() {
  const { snapshot, run, call, busy } = useHost();
  const rows = snapshot.quotas || [];
  return (
    <Panel eyebrow="Hạn mức" title="Quota theo từng nguồn" description="Số còn lại chỉ hiện khi nguồn cung cấp dữ liệu. Trạng thái CLI đã đăng nhập không có nghĩa là còn lượt sử dụng."
      actions={<Button icon={RefreshCw} disabled={busy} onClick={() => run(() => call('/api/quotas/refresh', {}), { success: 'Đã kiểm tra lại quota.' })}>Kiểm tra lại</Button>}>
      {rows.length === 0 && <Empty title="Chưa có dữ liệu quota" />}
      <div className="quota-grid">
        {rows.map((item) => {
          const remaining = typeof item.remaining === 'number' ? item.remaining : null;
          const limit = typeof item.limit === 'number' ? item.limit : null;
          const ratio = remaining !== null && limit ? Math.max(0, Math.min(1, remaining / limit)) : null;
          const tone = item.status === 'limited' ? 'danger' : item.status === 'measured' ? 'ok' : item.status === 'unavailable' ? 'warn' : 'muted';
          const isLark = item.id === 'lark_personal' || item.id === 'lark';
          return (
            <article key={item.id} className="quota">
              <span className="eyebrow">{QUOTA_CATEGORY[item.kind] || 'Nguồn khác'}</span>
              <strong>{item.name}</strong>
              <Badge tone={tone}>{remaining !== null ? `${remaining} ${item.unit || 'lượt'} còn lại${limit ? ` / ${limit}` : ''}` : (isLark && item.status === 'limited' ? 'API báo lỗi quota' : QUOTA_STATE[item.status] || 'Chưa có số liệu')}</Badge>
              {ratio !== null && <progress className={`meter ${tone}`} value={ratio} max="1" aria-label={`Còn ${Math.round(ratio * 100)}%`} />}
              {item.resetAt && <span className="muted small">Làm mới {formatDateTime(item.resetAt)}</span>}
              {item.detail && <span className="muted small">{String(item.detail).slice(0, 220)}</span>}
              {isLark && (
                <>
                  <span className="muted small">Số lượt đã dùng nằm ở Lark Admin → Billing → My Quota → API usage. Host chưa đọc được số này.</span>
                  <div className="row-actions">
                    <a className="link" href="https://www.larksuite.com/admin" target="_blank" rel="noreferrer">Lark Admin</a>
                    <a className="link" href="https://open.larksuite.com/document/uAjLw4CM/ukTMukTMukTM/api-call-guide/api-billing" target="_blank" rel="noreferrer">Về quota API</a>
                  </div>
                </>
              )}
              {item.checkedAt && <span className="muted small">Kiểm tra {formatDateTime(item.checkedAt)}</span>}
            </article>
          );
        })}
      </div>
    </Panel>
  );
}

// ---------- Tự động hóa ----------
function AutomationSection() {
  const { snapshot, run, call, busy } = useHost();
  const automation = snapshot.automation || {};
  function save(patch) {
    return run(() => call('/api/automation', {
      autoAnalyze: automation.autoAnalyze === true,
      autoReply: automation.autoReply === true,
      replyAs: automation.replyAs || 'user',
      analysisLanguage: automation.analysisLanguage || 'vi',
      ...patch,
    }), { success: 'Đã lưu tự động hóa.' });
  }
  return (
    <Panel eyebrow="Tự động hóa" title="Hành vi tự động" description="Quét định kỳ và tạm dừng nằm ở trang Overall. Ở đây chỉ chỉnh cách agent tự xử lý và trả lời.">
      <div className="stack-tight">
        <Switch label="Tự phân tích tin mới" description="Khi có tin tag bạn hoặc báo bug, agent tự phân tích."
          checked={automation.autoAnalyze === true} disabled={busy} onChange={(value) => save({ autoAnalyze: value })} />
        <Switch label="Tự trả lời sau phân tích" description="Bot hoặc tài khoản của bạn tự trả lời thread khi kiểm chứng đạt."
          checked={automation.autoReply === true} disabled={busy} onChange={(value) => save({ autoReply: value })} />
      </div>
      <div className="grid-2">
        <Field label="Danh tính trả lời trên Lark" htmlFor="reply-as">
          <Segmented label="Danh tính trả lời" options={[{ value: 'user', label: 'Tài khoản cá nhân' }, { value: 'bot', label: 'Bot ứng dụng' }]}
            value={automation.replyAs === 'bot' ? 'bot' : 'user'} onChange={(value) => save({ replyAs: value })} disabled={busy} />
        </Field>
        <Field label="Ngôn ngữ phân tích" htmlFor="lang">
          <Segmented label="Ngôn ngữ phân tích" options={[{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }]}
            value={automation.analysisLanguage === 'en' ? 'en' : 'vi'} onChange={(value) => save({ analysisLanguage: value })} disabled={busy} />
        </Field>
      </div>
      <p className="hint">Bản trả lời dùng ngôn ngữ của người hỏi hoặc người báo bug.</p>
    </Panel>
  );
}

// Dòng trạng thái 24/7 của một mục: chỉ hiện các yêu cầu thuộc mục này và đang đỏ/vàng.
function ReadinessNotes({ target, requirements = [] }) {
  const rows = requirements.filter((item) => item.target === target && severityOf(item));
  if (!rows.length) return null;
  return (
    <ul className="readiness-notes" aria-label="Cần xử lý để trực ca">
      {rows.map((item) => (
        <li key={item.id}>
          <span className={`dot ${severityOf(item)}`} aria-label={severityOf(item) === 'red' ? 'Thiếu' : 'Cảnh báo'} />
          <strong>{item.name}</strong>
          <span className="muted"> — {item.detail}</span>
          {item.hint && <span className="muted"> · {item.hint}</span>}
        </li>
      ))}
    </ul>
  );
}

export default function SystemPage({ section, nodes, requirements = [], severity = {} }) {
  const current = SECTIONS.find((item) => item.id === section)?.id || 'connections';
  const notes = <ReadinessNotes target={current} requirements={requirements} />;
  const body = {
    connections: <ConnectionsSection />,
    code: <CodeSection />,
    sources: <SourcesSection />,
    ai: <AiSection />,
    quota: <QuotaSection />,
    automation: <AutomationSection />,
    security: <SecuritySection />,
  }[current];
  return (
    <div className="system">
      <nav className="subnav" aria-label="Mục hệ thống">
        {SECTIONS.map((item) => (
          <a key={item.id} href={`#/system/${item.id}`} className={current === item.id ? 'active' : ''} aria-current={current === item.id ? 'page' : undefined}>
            {item.label}
            {severity[item.id] && <span className={`dot ${severity[item.id]}`} aria-label={severity[item.id] === 'red' ? 'Thiếu, cần xử lý' : 'Cảnh báo'} />}
          </a>
        ))}
      </nav>
      <div className="system-body">{notes}{body}</div>
    </div>
  );
}
