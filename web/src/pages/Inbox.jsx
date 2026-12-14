import React, { useEffect, useMemo, useState } from 'react';
import { Bug, ChevronDown, ChevronUp, ExternalLink, FilePen, Image as ImageIcon, Send, Sparkles, Wrench, X, XCircle } from 'lucide-react';
import { useHost } from '../host.jsx';
import { go } from '../lib/route.js';
import { formatDateTime, larkItemUrl } from '../lib/format.js';
import { Badge, Button, Dialog, Empty, Field, Panel, Segmented, Switch } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import { MentionText } from '../components/Mentions.jsx';

export const JOB_TYPE_LABEL = {
  analyze: 'Phân tích', draft: 'Soạn bản nháp', solve: 'Giao bug', direct_draft: 'Soạn tin riêng',
  contact_profile: 'Tra contact', group_document: 'Tài liệu',
};

// One rule set for every job card: what happened, and whether a reply reached Lark.
export function jobStatus(job) {
  const reply = job.reply || {};
  const pendingDirect = job.type === 'direct_draft' && job.status === 'completed' && !job.sentAt;
  if (job.status === 'running') return { label: 'Đang kiểm tra', tone: 'info' };
  if (job.status === 'queued') return { label: 'Sắp chạy', tone: 'muted' };
  if (job.status === 'interrupted') return { label: 'Cần chạy lại', tone: 'warn' };
  if (job.status === 'failed') return { label: 'Cần xem lại', tone: 'danger' };
  if (pendingDirect) return { label: 'Chờ bạn gửi', tone: 'warn' };
  if (reply.status === 'review_blocked') return { label: 'Cần kiểm chứng', tone: 'warn' };
  return { label: 'Đã phân tích', tone: 'ok' };
}

export function replyLabel(reply) {
  return ({
    sent: 'Đã trả lời Lark', already_replied: 'Bạn đã trả lời', watching: 'Đang theo dõi',
    review_blocked: 'Chưa gửi · cần kiểm chứng', failed: 'Gửi thất bại', sending: 'Đang gửi',
  })[reply?.status] || 'Chưa gửi trả lời';
}

export function JobSummary({ job }) {
  const status = jobStatus(job);
  const title = String(job.label || JOB_TYPE_LABEL[job.type] || 'Phiên agent').replace(/^Analyze · /, '');
  const href = job.type === 'direct_draft'
    ? `#/direct?job=${encodeURIComponent(job.id)}`
    : `#/inbox?job=${encodeURIComponent(job.id)}`;
  return (
    <a className="job-row" href={href} >
      <div className="job-row-main">
        <strong>{title}</strong>
        <span className="muted small">{formatDateTime(job.createdAt)} · {JOB_TYPE_LABEL[job.type] || job.type}</span>
      </div>
      <Badge tone={status.tone}>{status.label}</Badge>
    </a>
  );
}

export function JobCard({ job, expanded, onToggle, onCancel, canCancel, onOpenLark, onUseDraft, canUseDraft }) {
  const status = jobStatus(job);
  const reply = job.reply || null;
  const sources = job.evidenceSources || [];
  const okSources = sources.filter((item) => item.status === 'ok').length;
  const review = job.review || null;
  const output = String(job.output || '');
  return (
    <article className="job-card">
      <button type="button" className="job-head" onClick={onToggle} aria-expanded={expanded}>
        <span className="job-title">{String(job.label || JOB_TYPE_LABEL[job.type] || 'Phiên agent').replace(/^Analyze · /, '')}</span>
        <Badge tone={status.tone}>{status.label}</Badge>
        {expanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>
      <p className="muted small">
        Nhận lúc {formatDateTime(job.createdAt)}{job.finishedAt ? ` · xong lúc ${formatDateTime(job.finishedAt)}` : ''}
      </p>
      {output && !expanded && <p className="job-output">{output.slice(0, 220)}{output.length > 220 ? '…' : ''}</p>}
      <div className="badges">
        <Badge tone={reply?.status === 'sent' || reply?.status === 'watching' ? 'ok' : 'muted'}>
          {job.type === 'direct_draft' && job.sentAt ? 'Đã gửi tài liệu' : replyLabel(reply)}
        </Badge>
        {sources.length > 0 && <Badge tone={okSources === sources.length ? 'ok' : 'warn'}>{okSources}/{sources.length} nguồn OK</Badge>}
        {job.imageCount > 0 && <Badge>{job.imageCount} ảnh</Badge>}
        {(job.providerAttempts || []).length > 0 && <Badge>{job.providerAttempts.join(' → ')}</Badge>}
        {review && <Badge tone={review.approved ? 'ok' : 'warn'}>{review.skipped ? 'Kiểm chứng đã tắt' : review.approved ? 'Kiểm chứng đạt' : 'Kiểm chứng chưa đạt'}</Badge>}
      </div>
      {canUseDraft && (
        <Button variant="ghost" icon={FilePen} onClick={onUseDraft}>Dùng bản nháp này</Button>
      )}
      {expanded && (
        <div className="job-detail">
          {output && (
            <>
              <p className="eyebrow">Kết luận</p>
              <p className="prewrap">{output}</p>
            </>
          )}
          {job.status === 'interrupted' && <p className="warn small">Host đã khởi động lại khi job chưa xong. Mở tin gốc, kiểm tra thread mới nhất rồi chạy phân tích lại.</p>}
          {job.draft && <><p className="eyebrow">Bản nháp</p><p className="prewrap">{job.draft}</p></>}
          {job.documentUrl && <p className="small">Tài liệu đã đọc: <a href={job.documentUrl} target="_blank" rel="noreferrer">{job.documentUrl}</a></p>}
          {(job.repoSources || []).length > 0 && (
            <p className="small muted">Code đã đọc: {job.repoSources.map((item) => `${item.name} (${item.source === 'gitlab' ? 'GitLab' : 'local'})`).join(', ')}</p>
          )}
          {job.triage && <p className="small muted">Phân loại: {job.triage.kind} · {job.triage.action} · {job.triage.reason}</p>}
          {job.implementation && <p className="small">Code: {job.implementation.status} · {job.implementation.repo}{job.worktree ? ` · ${job.worktree}` : ''}</p>}
          {job.tokenUsage && (
            <p className="small muted">Model: {[...new Set((job.tokenUsage.calls || []).map((call) => call.model || call.requestedModel || call.provider).filter(Boolean))].join(', ') || job.selectedModel || job.usedProvider || '—'} · Token: {job.tokenUsage.inputTokens} vào · {job.tokenUsage.outputTokens} ra · {job.tokenUsage.cachedInputTokens} đọc cache · {job.tokenUsage.cacheCreationInputTokens || 0} tạo cache</p>
          )}
          {sources.length > 0 && (
            <>
              <p className="eyebrow">Nguồn bằng chứng</p>
              <ul className="plain-list small">
                {sources.map((item) => (
                  <li key={item.id || item.name}>{item.status === 'ok' ? '✓' : '⚠'} {item.name}{item.status === 'ok' ? '' : ` · ${String(item.error || '').slice(0, 160)}`}</li>
                ))}
              </ul>
            </>
          )}
          {review && (
            <>
              <p className="eyebrow">Kiểm chứng</p>
              <ul className="plain-list small">
                {(review.checks || []).map((check, index) => (
                  <li key={index}>Vòng {check.round} · {check.reviewer}: {check.verdict} — {check.reason}</li>
                ))}
              </ul>
            </>
          )}
          {reply && (
            <p className="small">
              Trạng thái trả lời: {replyLabel(reply)}{reply.messageId ? ` · ID ${reply.messageId}` : ''}
            </p>
          )}
          <div className="row-actions">
            {onOpenLark && <Button variant="ghost" icon={ExternalLink} onClick={onOpenLark}>Mở tin trong Lark</Button>}
            {canCancel && <Button variant="danger" icon={XCircle} onClick={onCancel}>Hủy phiên</Button>}
          </div>
        </div>
      )}
    </article>
  );
}

function ThreadView({ thread, selected, images, imagesLoading, imageError }) {
  if (!thread.length) return <p className="muted small">Đang tải hội thoại…</p>;
  return (
    <ol className="thread">
      {thread.slice(0, 20).map((item) => {
        const isSelected = selected && item.id === selected.id;
        return (
          <li key={item.id || `${item.author}-${item.text}`} className={`bubble ${item.self ? 'self' : ''}`}>
            <p className="bubble-author">{item.author}</p>
            <p className="prewrap"><MentionText text={String(item.text || '').replace(/!?\[Image\]\(img_[\w-]+\)/g, '[Ảnh đính kèm]')} users={item.mentionedUsers || []} selfId={selected?.selfId} /></p>
            {isSelected && imagesLoading && <p className="muted small">Đang tải ảnh đính kèm…</p>}
            {isSelected && imageError && <p className="warn small">Chưa mở được ảnh: {imageError}</p>}
            {isSelected && images.map((src, index) => (
              <img key={index} className="thread-image" src={src} alt={`Ảnh đính kèm ${index + 1}`} />
            ))}
          </li>
        );
      })}
    </ol>
  );
}

function MessageDetail({ message, job, jobs, reply, setReply, thread, images, imagesLoading, imageError }) {
  const { snapshot, run, call, busy } = useHost();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const workspace = snapshot.workspace || {};
  const automation = snapshot.automation || {};
  const repoPaths = (workspace.repos || []).map((repo) => repo.path).filter(Boolean);
  const larkLink = larkItemUrl(message);
  const relatedIssues = message.relatedIssues || [];
  const selfTest = message.selfTest === true;
  const existingReply = thread.some((item) => item.self === true);
  const canSendHere = message.source !== 'lark_personal' || snapshot.connections?.some((item) => item.id === 'lark_personal' && item.connected);
  const replyTo = message.source === 'lark_personal' ? message.id : message.threadId;
  const identity = automation.replyAs === 'bot' && message.source === 'lark_personal'
    ? 'Lark bot'
    : message.source === 'lark_personal'
      ? (snapshot.connections || []).find((item) => item.id === 'lark_personal')?.detail || 'Lark cá nhân'
      : message.source;
  const primaryLabel = snapshot.modelPolicy?.codingPrimary === 'codex' ? 'Codex → Claude' : 'Claude → Codex';
  const draftJob = jobs.find((item) => item.type === 'draft' && item.messageId === message.id && item.source === message.source);
  const draftText = job?.draft || draftJob?.draft || draftJob?.output || '';

  const markRead = useMarkAction();

  async function analyze(autoWork) {
    await run(() => call('/api/analyze', {
      source: message.source, targetId: message.targetId, messageId: message.id,
      provider: 'auto', repoPaths, autoWork,
    }), { success: 'Đã giao phân tích cho agent.' });
  }

  async function draft() {
    await run(() => call('/api/draft', {
      source: message.source, targetId: message.targetId, threadId: message.threadId,
      messageId: message.id, provider: 'auto', repoPaths,
    }), { success: 'Đang soạn bản nháp.' });
  }

  async function send() {
    setConfirm(false);
    const parts = { source: message.source, targetId: message.targetId };
    await run(async () => {
      await call('/api/send', {
        ...parts, replyTo, text: reply.trim(),
        sendAs: automation.replyAs === 'bot' && message.source === 'lark_personal' ? 'bot' : 'user',
      });
      setReply('');
    }, { success: 'Đã gửi trả lời vào thread.' });
  }

  return (
    <div className="detail">
      <header className="detail-head">
        <div>
          <p className="eyebrow">{message.source === 'slack' ? 'Slack' : 'Lark'} · {message.targetName}</p>
          <h3>{message.author}</h3>
          <p className="muted small">{formatDateTime(message.time)}</p>
        </div>
        <div className="badges">
          {selfTest && <Badge tone="warn">Tin thử · bạn tự gửi</Badge>}
          {message.mentionsMe && !selfTest && <Badge tone="warn">@ Tag bạn</Badge>}
          {message.isBug && !selfTest && <Badge tone="danger">Báo bug</Badge>}
          {existingReply && <Badge tone="ok">Bạn đã trả lời thread</Badge>}
          {message.mark === 'read'
            ? <Button variant="ghost" onClick={() => markRead('message', message, null, 'Đã đưa lại vào Tin cần xử lý.')}>Bỏ đánh dấu đã đọc</Button>
            : <Button variant="ghost" onClick={() => markRead('message', message, 'read', 'Đã đánh dấu đã đọc.')}>Đánh dấu đã đọc</Button>}
        </div>
      </header>
      {relatedIssues.length > 0 && (
        <ul className="plain-list small related">
          {relatedIssues.map((issue, index) => (
            <li key={index}><Bug size={14} aria-hidden="true" /> {issue.repo} #{issue.number} · {issue.title}{issue.reason ? ` — ${issue.reason}` : ''}</li>
          ))}
        </ul>
      )}
      <div className="thread-box">
        <ThreadView thread={thread} selected={message} images={images} imagesLoading={imagesLoading} imageError={imageError} />
      </div>
      {larkLink && (
        <Button variant="ghost" icon={ExternalLink} onClick={() => window.open(larkLink, '_blank', 'noopener')}>
          {message.messageUrl ? 'Mở tin trong Lark' : 'Mở chat Lark'}
        </Button>
      )}

      <section className="agent-actions" aria-label="Hành động agent">
        <p className="eyebrow">Agent</p>
        <div className="row-actions">
          <Button variant="primary" icon={Sparkles} onClick={() => analyze(false)} disabled={busy}>
            Phân tích {primaryLabel}
          </Button>
          <Button icon={Wrench} onClick={() => analyze(true)} disabled={busy}>Phân tích & sửa nếu đủ bằng chứng</Button>
          <Button icon={FilePen} onClick={draft} disabled={busy}>Soạn bản nháp</Button>
        </div>
        <p className="hint">Phân tích đọc các repo đã cho phép và nguồn CLI đang bật. Sửa code chỉ chạy khi bằng chứng đủ mạnh.</p>
      </section>

      {job ? (
        <section className="analysis">
          <p className="eyebrow">Kết quả agent</p>
          <JobCard
            job={job}
            expanded={expanded === job.id || expanded === null}
            onToggle={() => setExpanded(expanded === job.id ? '' : job.id)}
            canCancel={job.status === 'queued' || job.status === 'running'}
            onCancel={() => run(() => call(`/api/jobs/${job.id}/cancel`, {}), { success: 'Đã hủy phiên.' })}
            onOpenLark={larkLink ? () => window.open(larkLink, '_blank', 'noopener') : null}
            canUseDraft={Boolean(draftText) && job.status === 'completed'}
            onUseDraft={() => setReply(draftText)}
          />
        </section>
      ) : (
        <Empty title="Chưa phân tích tin này">Chọn “Phân tích” để agent đọc thread và bằng chứng trước khi trả lời.</Empty>
      )}

      <section className="composer">
        <Field label="Trả lời vào thread" htmlFor="reply-text" hint={
          selfTest ? 'Tin thử không cần trả lời.' : automation.autoReply
            ? 'Tự trả lời đang bật: sau khi phân tích, hệ thống có thể tự trả lời thread.'
            : 'Xem kết quả trước khi gửi.'}>
          <textarea id="reply-text" rows={4} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Nội dung trả lời…" />
        </Field>
        {!canSendHere && <p className="hint">Lark cá nhân đang ở chế độ đọc, chưa có quyền gửi.</p>}
        <div className="row-actions">
          <Button variant="primary" icon={Send} onClick={() => setConfirm(true)} disabled={busy || !reply.trim() || !canSendHere}>
            Gửi trả lời vào thread
          </Button>
        </div>
      </section>

      <Dialog
        open={confirm}
        title="Xác nhận gửi tin nhắn"
        onClose={() => setConfirm(false)}
        footer={<>
          <Button onClick={() => setConfirm(false)}>Hủy</Button>
          <Button variant="primary" icon={Send} onClick={send} disabled={busy}>Gửi vào {message.source === 'slack' ? 'Slack' : 'Lark'}</Button>
        </>}
      >
        <dl className="confirm">
          <dt>Người gửi</dt><dd>{identity}</dd>
          <dt>Chat</dt><dd>{message.targetName}</dd>
          <dt>Trả lời</dt><dd>tin của {message.author}</dd>
        </dl>
        <p className="prewrap confirm-text">{reply}</p>
      </Dialog>
    </div>
  );
}

function ComposeNew({ targets }) {
  const { run, call, busy } = useHost();
  const [filter, setFilter] = useState('');
  const [target, setTarget] = useState('');
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const shown = targets.filter((item) => `${item.name} ${item.source}`.toLowerCase().includes(filter.toLowerCase())).slice(0, 40);
  const chosen = targets.find((item) => `${item.source}:${item.id}` === target);
  async function send() {
    setConfirm(false);
    await run(async () => {
      await call('/api/send', { source: chosen.source, targetId: chosen.id, replyTo: null, text: text.trim(), sendAs: 'user' });
      setText('');
    }, { success: `Đã gửi tin cho ${chosen.name}.` });
  }
  return (
    <div className="detail">
      <Field label="Tìm người nhận hoặc kênh" htmlFor="target-filter">
        <input id="target-filter" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Gõ tên để lọc…" />
      </Field>
      <ul className="target-list" role="radiogroup" aria-label="Người nhận">
        {shown.map((item) => {
          const key = `${item.source}:${item.id}`;
          return (
            <li key={key}>
              <button type="button" role="radio" aria-checked={target === key} className={target === key ? 'active' : ''}
                onClick={() => setTarget(key)} disabled={item.canSend === false}>
                <span>{item.name}</span>
                <span className="muted small">{item.source}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Field label="Nội dung" htmlFor="new-text" hint="Tin mới luôn được xác nhận trước khi gửi.">
        <textarea id="new-text" rows={4} value={text} onChange={(event) => setText(event.target.value)} />
      </Field>
      <div className="row-actions">
        <Button variant="primary" icon={Send} onClick={() => setConfirm(true)} disabled={busy || !chosen || !text.trim()}>Gửi tin nhắn</Button>
      </div>
      <Dialog open={confirm} title="Xác nhận gửi tin nhắn" onClose={() => setConfirm(false)}
        footer={<><Button onClick={() => setConfirm(false)}>Hủy</Button><Button variant="primary" onClick={send} disabled={busy}>Gửi</Button></>}>
        <dl className="confirm"><dt>Chat</dt><dd>{chosen?.name}</dd><dt>Nguồn</dt><dd>{chosen?.source}</dd></dl>
        <p className="prewrap confirm-text">{text}</p>
      </Dialog>
    </div>
  );
}

// Đánh dấu đã đọc / đã xử lý. Mục đã đánh dấu chuyển sang “Đã xử lý”, không hiện trong danh sách chính.
export function useMarkAction() {
  const { run, call } = useHost();
  return (kind, item, state, success) => run(() => call('/api/marks', {
    kind, source: item.source, id: item.id, repo: item.repo, number: item.number, title: item.title, state,
  }), { success });
}

function MarkButton({ onMark, state, label, restoreLabel }) {
  const { busy } = useHost();
  if (state) return <Button variant="ghost" disabled={busy} onClick={() => onMark(null)}>{restoreLabel}</Button>;
  return <Button variant="ghost" disabled={busy} onClick={() => onMark('done')}>{label}</Button>;
}

function BugsTab({ issues, archive }) {
  const { run, call, busy } = useHost();
  const mark = useMarkAction();
  if (!issues.length) return <Empty icon={Bug} title={archive ? 'Chưa có bug nào đã xử lý' : 'Không có bug nào'}>Chưa có issue gắn nhãn bug trong các repo đã cấu hình.</Empty>;
  return (
    <ul className="issue-list">
      {issues.slice(0, 30).map((issue) => (
        <li key={`${issue.source}-${issue.repo}-${issue.number}`}>
          <div>
            <strong>{issue.title}</strong>
            <p className="muted small">{issue.source || 'github'} · {issue.repo} · #{issue.number}</p>
          </div>
          <div className="row-actions">
            {!archive && (
              <Button
                disabled={busy || issue.canSolve === false}
                onClick={() => run(() => call('/api/solve', {
                  repoName: issue.repo, number: issue.number, issueSource: issue.source || 'github', provider: 'auto',
                }), { success: 'Đã giao bug cho agent.' })}
              >
                {issue.canSolve === false ? 'Cần repo local' : 'Giao agent'}
              </Button>
            )}
            <MarkButton state={issue.mark} label="Đã xử lý / không liên quan" restoreLabel="Đưa lại"
              onMark={(state) => mark('bug', issue, state, state ? 'Đã chuyển sang Đã xử lý.' : 'Đã đưa lại vào danh sách.')} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function TasksTab({ tasks, archive }) {
  const mark = useMarkAction();
  if (!tasks.length) return <Empty title={archive ? 'Chưa có việc nào đã xử lý' : 'Không có việc từ nguồn khác'}>Các việc cần làm từ nguồn ngoài Lark và GitLab sẽ hiện ở đây.</Empty>;
  return (
    <ul className="issue-list">
      {tasks.slice(0, 40).map((task, index) => (
        <li key={index}>
          <div>
            <strong>{task.title}</strong>
            <p className="muted small">{task.source}{task.due ? ` · đến hạn ${formatDateTime(task.due)}` : ''}</p>
            {task.detail && <p className="small">{task.detail}</p>}
          </div>
          <div className="row-actions">
            <MarkButton state={task.mark} label="Đã xử lý" restoreLabel="Đưa lại"
              onMark={(state) => mark('task', task, state, state ? 'Đã chuyển sang Đã xử lý.' : 'Đã đưa lại vào danh sách.')} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function InboxPage({ params }) {
  const { snapshot, jobs, call, refresh } = useHost();
  const [tab, setTab] = useState(params.tab || 'messages');
  const [filter, setFilter] = useState(['bug', 'mention'].includes(params.filter) ? params.filter : 'all');
  const [query, setQuery] = useState('');
  // 'open' = chưa xử lý; 'archive' = đã đọc / đã xử lý (ẩn khỏi danh sách chính).
  const [view, setView] = useState('open');
  const [selectedKey, setSelectedKey] = useState(null);
  const [composing, setComposing] = useState(false);
  const [reply, setReply] = useState('');
  const [thread, setThread] = useState([]);
  const [images, setImages] = useState([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [imageError, setImageError] = useState('');
  const messages = snapshot.messages || [];
  const testMessages = snapshot.testMessages || [];
  const issues = snapshot.issues || [];
  const tasks = snapshot.tasks || [];
  const targets = snapshot.targets || [];
  const archive = view === 'archive';
  const inView = (item) => (archive ? !!item.mark : !item.mark);
  const openMessages = messages.filter(inView);
  const bugCount = openMessages.filter((item) => item.isBug === true).length;
  const mentionCount = openMessages.filter((item) => item.mentionsMe === true).length;
  const shownIssues = issues.filter(inView);
  const shownTasks = tasks.filter(inView);
  const archivedCount = messages.filter((item) => item.mark).length + issues.filter((item) => item.mark).length
    + tasks.filter((item) => item.mark).length;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return messages.filter((item) => {
      if (!inView(item)) return false;
      if (filter === 'bug' && item.isBug !== true) return false;
      if (filter === 'mention' && item.mentionsMe !== true) return false;
      if (!needle) return true;
      return `${item.author} ${item.targetName} ${item.text}`.toLowerCase().includes(needle);
    });
  }, [messages, filter, query, view]);

  const selected = messages.find((item) => `${item.source}:${item.id}` === selectedKey)
    || testMessages.find((item) => `${item.source}:${item.id}` === selectedKey) || null;
  const selectedJob = selected ? jobs.find((job) => job.messageId === selected.id && job.source === selected.source) : null;

  // Deep link from an activity row: open its message.
  useEffect(() => {
    if (!params.job) return;
    const job = jobs.find((item) => item.id === params.job);
    if (job?.messageId) {
      setTab('messages');
      setSelectedKey(`${job.source}:${job.messageId}`);
    }
  }, [params.job, jobs]);

  useEffect(() => {
    if (!selected) { setThread([]); setImages([]); return undefined; }
    let cancelled = false;
    setThread([]);
    setImages([]);
    setImageError('');
    setReply('');
    const query = new URLSearchParams({ source: selected.source, targetId: selected.targetId, threadId: selected.threadId || '' });
    call(`/api/thread?${query}`)
      .then((result) => { if (!cancelled) setThread(result.messages || []); })
      .catch(() => { if (!cancelled) setThread([]); });
    if (selected.source === 'lark_personal' && String(selected.text).includes('[Image]')) {
      setImagesLoading(true);
      const imageQuery = new URLSearchParams({ source: selected.source, targetId: selected.targetId, messageId: selected.id });
      call(`/api/message-images?${imageQuery}`, undefined, { timeout: 90000 })
        .then((result) => { if (!cancelled) setImages(result.images || []); })
        .catch((error) => { if (!cancelled) setImageError(String(error.message || error)); })
        .finally(() => { if (!cancelled) setImagesLoading(false); });
    }
    return () => { cancelled = true; };
  }, [selectedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const tabOptions = [
    { value: 'messages', label: 'Tin nhắn', count: openMessages.length },
    { value: 'bugs', label: 'Bug', count: shownIssues.length },
    { value: 'tasks', label: 'Việc khác', count: shownTasks.length },
  ];
  const viewOptions = [
    { value: 'open', label: 'Chưa xử lý' },
    { value: 'archive', label: 'Đã xử lý', count: archivedCount },
  ];

  return (
    <div className="inbox">
      <div className="inbox-toolbar">
        <Segmented label="Loại việc" options={tabOptions} value={tab} onChange={(value) => { setTab(value); setComposing(false); }} />
        <Segmented label="Trạng thái" options={viewOptions} value={view} onChange={setView} />
        {tab === 'messages' && (
          <Button icon={FilePen} onClick={() => { setComposing(true); setSelectedKey(null); }}>Soạn tin mới</Button>
        )}
      </div>

      {tab === 'messages' && (
        <div className="split">
          <Panel className="list-pane" title={archive ? 'Tin đã đọc' : 'Tin cần xử lý'} description={`${visible.length} / ${messages.length} tin`}>
            <div className="list-tools">
              <Segmented
                label="Bộ lọc tin"
                options={[
                  { value: 'all', label: 'Tất cả', count: messages.length },
                  { value: 'bug', label: 'Bug', count: bugCount },
                  { value: 'mention', label: 'Tag bạn', count: mentionCount },
                ]}
                value={filter}
                onChange={setFilter}
              />
              <input className="search" type="search" placeholder="Tìm người, chat, nội dung…" value={query}
                onChange={(event) => setQuery(event.target.value)} aria-label="Tìm tin nhắn" />
            </div>
            {visible.length === 0 && (
              <Empty title={messages.length ? 'Không có tin khớp bộ lọc' : 'Chưa có tin cần xử lý'}>
                Lượt quét tiếp theo ở trang Tổng quan. Tin bạn tự gửi nằm trong mục Tin thử bên dưới.
              </Empty>
            )}
            <ul className="message-list">
              {visible.slice(0, 40).map((item) => {
                const key = `${item.source}:${item.id}`;
                const job = jobs.find((entry) => entry.messageId === item.id && entry.source === item.source);
                return (
                  <li key={key}>
                    <button type="button" className={`message ${selectedKey === key ? 'active' : ''}`} onClick={() => { setSelectedKey(key); setComposing(false); }}>
                      <span className="message-top">
                        <Badge tone={item.source === 'slack' ? 'pink' : 'info'}>{item.source}</Badge>
                        <strong>{item.author}</strong>
                        <span className="muted small">{formatDateTime(item.time)}</span>
                      </span>
                      <span className="muted small">{item.targetName}</span>
                      <span className="message-text">{String(item.text || '').slice(0, 160)}</span>
                      <span className="badges">
                        {item.isBug && <Badge tone="danger">Bug</Badge>}
                        {item.mentionsMe && <Badge tone="warn">Tag bạn</Badge>}
                        {job && <Badge tone={jobStatus(job).tone}>{jobStatus(job).label}</Badge>}
                        {(item.relatedIssues || []).length > 0 && <Badge tone="ok">Liên quan issue</Badge>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {testMessages.length > 0 && (
              <details className="test-messages">
                <summary>Tin thử · {testMessages.length} tin bạn tự gửi (không tính là việc)</summary>
                <ul className="message-list">
                  {testMessages.slice(0, 20).map((item) => (
                    <li key={`test-${item.source}:${item.id}`}>
                      <button type="button" className={`message ${selectedKey === `${item.source}:${item.id}` ? 'active' : ''}`}
                        onClick={() => { setSelectedKey(`${item.source}:${item.id}`); setComposing(false); }}>
                        <span className="message-top"><strong>{item.author}</strong><span className="muted small">{formatDateTime(item.time)}</span></span>
                        <span className="message-text">{String(item.text || '').slice(0, 120)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>

          <Panel className="detail-pane" title={composing ? 'Tin nhắn mới' : selected ? 'Điều tra và trả lời' : 'Chi tiết'}
            actions={(selected || composing) ? <Button variant="ghost" icon={X} onClick={() => { setSelectedKey(null); setComposing(false); }}>Đóng</Button> : null}>
            {composing && <ComposeNew targets={targets} />}
            {!composing && selected && (
              <MessageDetail
                message={selected} job={selectedJob} jobs={jobs} reply={reply} setReply={setReply}
                thread={thread} images={images} imagesLoading={imagesLoading} imageError={imageError}
              />
            )}
            {!composing && !selected && (
              <Empty icon={ImageIcon} title="Chọn một tin để điều tra">
                Mở một tin báo bug hoặc tin tag bạn để xem thread, phân tích bằng chứng và soạn trả lời.
              </Empty>
            )}
          </Panel>
        </div>
      )}

      {tab === 'bugs' && <Panel title={archive ? 'Bug đã xử lý' : 'Bug cần giải quyết'} description="Giao cho agent khi repo đã có bản local hoặc GitLab được cho phép. Đánh dấu khi đã xử lý hoặc không liên quan để ẩn khỏi danh sách."><BugsTab issues={shownIssues} archive={archive} /></Panel>}
      {tab === 'tasks' && <Panel title={archive ? 'Việc đã xử lý' : 'Việc từ nguồn khác'}><TasksTab tasks={shownTasks} archive={archive} /></Panel>}

      {tab === 'messages' && jobs.length > 0 && (
        <Panel title="Lịch sử phân tích" description="Các phiên gần đây. Mở một phiên để xem chi tiết.">
          <div className="job-list">
            {jobs.slice(0, 12).map((job) => <JobSummary key={job.id} job={job} />)}
          </div>
        </Panel>
      )}
    </div>
  );
}
