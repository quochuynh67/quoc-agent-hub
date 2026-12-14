import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, ChevronDown, ChevronUp, RotateCcw, Send } from 'lucide-react';
import { useHost } from '../host.jsx';
import { useToast } from '../components/Toast.jsx';
import { formatDateTime } from '../lib/format.js';
import { Badge, Button, Dialog, Empty, Panel } from '../components/ui.jsx';

const STAGES = [
  { id: 'investigate', label: 'Điều tra nguồn và repo' },
  { id: 'draft', label: 'Soạn theo giọng của bạn' },
  { id: 'verify', label: 'Kiểm chứng độc lập' },
  { id: 'ready', label: 'Sẵn sàng để bạn duyệt' },
];

const DIRECT_COMMAND = /^\s*chat\s+(?:với|voi)\s+(.+?)\s+(?:về|ve)\s+([\s\S]+)$/i;
const LINK = /https?:\/\/\S+/i;
const SEND_DIRECT = /^\s*(?:gửi|gởi|nhắn|send)\s+(?:tin(?:\s+nhắn)?\s+)?(?:cho|tới|đến|to)\s+(.+?)\s*[:：,，]\s*["“']?([\s\S]+?)["”']?\s*$/iu;
const SEND_DIRECT_QUOTED = /^\s*(?:gửi|gởi|nhắn|send)\s+(?:tin(?:\s+nhắn)?\s+)?(?:cho|tới|đến|to)\s+(.+?)\s+["“']([^"”']+)["”']\s*$/iu;

// Understands two commands: "chat với <người> về <vấn đề>" and "<link tin Lark> phân tích và trả lời trong thread".
function parseCommand(text) {
  const value = String(text || '').trim();
  const link = value.match(LINK);
  if (link && /\/client\/(?:message|thread)\/|\/archives\//i.test(link[0])) {
    const topic = value.replace(link[0], '').replace(/\s+/g, ' ').trim();
    return { kind: 'thread', link: link[0].replace(/[),.;]+$/, ''), topic };
  }
  const direct = value.match(DIRECT_COMMAND);
  if (direct) return { kind: 'direct', person: direct[1].trim(), topic: direct[2].trim() };
  const send = value.match(SEND_DIRECT) || value.match(SEND_DIRECT_QUOTED);
  if (send) return { kind: 'send-direct', person: send[1].trim(), message: send[2].trim() };
  return null;
}

function stageIndex(job) {
  if (job.status === 'failed') return -1;
  if (job.status === 'completed') return STAGES.length;
  const index = STAGES.findIndex((stage) => stage.id === job.stage);
  return index < 0 ? 0 : index;
}

function conversationKeyOf(job) {
  return job.conversationKey || `dm:${job.recipientId}`;
}

function ProgressSteps({ job }) {
  const current = stageIndex(job);
  if (job.status === 'failed') return <p className="error-text prewrap small">{job.output}</p>;
  return (
    <ol className="progress" aria-label="Tiến trình">
      {STAGES.map((stage, index) => (
        <li key={stage.id} className={index < current ? 'done' : index === current && job.status !== 'completed' ? 'current' : ''}>
          <span className="step-dot">{index < current ? '✓' : index + 1}</span>
          <span>{stage.label}</span>
        </li>
      ))}
    </ol>
  );
}

function AssistantTurn({ job, draftText, onDraftChange, onSend, onRetry, busy }) {
  const [showFindings, setShowFindings] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [acknowledge, setAcknowledge] = useState(false);
  const sent = Boolean(job.sentAt);
  const ready = job.status === 'completed' && job.draft;
  const isThread = job.kind === 'thread' || job.type === 'thread_task';
  const who = job.recipientName || job.targetName || 'người nhận';
  const approved = job.draftApproved === true;
  if (job.type === 'assistant_chat') return (
    <div className="turn">
      <div className="bubble user-bubble"><p className="bubble-author">Bạn · {formatDateTime(job.createdAt)}</p><p className="prewrap">{job.question}</p></div>
      <div className="assistant-card">
        <p className="eyebrow"><Bot size={13} aria-hidden="true" /> {job.agentName || 'Trợ lý'}</p>
        {job.status === 'completed' ? <p className="prewrap">{job.output}</p>
          : job.status === 'failed' ? <><p className="error-text prewrap small">{job.output}</p><Button variant="ghost" icon={RotateCcw} disabled={busy} onClick={onRetry}>Thử lại</Button></>
            : <p className="muted small">Đang xử lý…</p>}
      </div>
    </div>
  );
  return (
    <div className="turn">
      <div className="bubble user-bubble">
        <p className="bubble-author">Bạn · {formatDateTime(job.createdAt)}</p>
        <p className="prewrap">{isThread
          ? `Phân tích và trả lời trong thread${job.messageText ? `: “${job.messageText.slice(0, 160)}”` : ''}${job.topic ? `\nGhi chú: ${job.topic}` : ''}`
          : `Chat với ${who} về: ${job.topic}`}</p>
      </div>
      <div className="assistant-card">
        <p className="eyebrow"><Bot size={13} aria-hidden="true" /> Trợ lý</p>
        {job.status !== 'completed' && job.status !== 'failed' && <ProgressSteps job={job} />}
        {job.status === 'failed' && (
          <>
            <ProgressSteps job={job} />
            <Button variant="ghost" icon={RotateCcw} disabled={busy} onClick={onRetry}>Thử lại</Button>
          </>
        )}
        {job.findings && (
          <div className="findings">
            <button type="button" className="link-btn" onClick={() => setShowFindings(!showFindings)} aria-expanded={showFindings}>
              {showFindings ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />} Kết quả điều tra
            </button>
            {showFindings && <pre className="doc-text">{job.findings}</pre>}
          </div>
        )}
        {ready && !sent && (
          <div className="draft">
            <div className="badges">
              <Badge tone={approved ? 'ok' : 'warn'}>{approved ? 'Đã kiểm chứng' : 'Chưa qua kiểm chứng'}</Badge>
              {isThread ? <Badge>Trả lời trong thread</Badge> : <Badge>Tin riêng tới {who}</Badge>}
            </div>
            <label className="field">
              <span>Nội dung sẽ gửi (có thể sửa)</span>
              <textarea rows={5} value={draftText} onChange={(event) => onDraftChange(event.target.value)} />
            </label>
            <div className="row-actions">
              <Button variant="primary" icon={Send} disabled={busy || !draftText.trim()} onClick={() => { setAcknowledge(false); setConfirm(true); }}>
                {isThread ? 'Gửi vào thread' : `Gửi cho ${who}`}
              </Button>
              <Button variant="ghost" icon={RotateCcw} disabled={busy} onClick={onRetry}>Điều tra lại</Button>
            </div>
          </div>
        )}
        {sent && (
          <div className="draft sent">
            <Badge tone="ok">Đã gửi {formatDateTime(job.sentAt)}</Badge>
            <p className="prewrap small">{job.sentText}</p>
          </div>
        )}
      </div>
      <Dialog open={confirm} title={isThread ? 'Xác nhận trả lời trong thread' : 'Xác nhận gửi tin nhắn'} onClose={() => setConfirm(false)}
        footer={<>
          <Button onClick={() => setConfirm(false)}>Hủy</Button>
          <Button variant="primary" icon={Send} disabled={busy || (!approved && !acknowledge)}
            onClick={() => { setConfirm(false); onSend(job, acknowledge); }}>
            {isThread ? 'Gửi trả lời' : `Gửi cho ${who}`}
          </Button>
        </>}>
        <dl className="confirm">
          <dt>Gửi tới</dt><dd>{isThread ? (job.targetName || 'thread Lark') : who}</dd>
          <dt>Tài khoản</dt><dd>Tài khoản Lark cá nhân của bạn</dd>
        </dl>
        <p className="prewrap confirm-text">{draftText}</p>
        {!approved && (
          <label className="check">
            <input type="checkbox" checked={acknowledge} onChange={(event) => setAcknowledge(event.target.checked)} />
            <span>Bản nháp chưa qua kiểm chứng. Tôi vẫn muốn gửi.</span>
          </label>
        )}
      </Dialog>
    </div>
  );
}

export default function AssistantPage() {
  const { jobs, call, run, busy } = useHost();
  const toast = useToast();
  const [text, setText] = useState('');
  const [agent, setAgent] = useState('auto');
  const [hint, setHint] = useState('');
  const [choices, setChoices] = useState(null);
  const [activeKey, setActiveKey] = useState(null);
  const [drafts, setDrafts] = useState({});
  const threadEnd = useRef(null);
  const submitting = useRef(false);

  const conversations = useMemo(() => {
    const map = new Map();
    for (const job of jobs.filter((item) => ['chat_task', 'thread_task', 'assistant_chat'].includes(item.type))) {
      const key = conversationKeyOf(job);
      if (!map.has(key)) map.set(key, { key, name: job.conversationName || job.recipientName || job.targetName || 'Cuộc chat', jobs: [], last: job.createdAt });
      map.get(key).jobs.push(job);
    }
    // /api/jobs lists newest first; show each conversation oldest first.
    return [...map.values()].map((item) => ({ ...item, jobs: [...item.jobs].reverse() }));
  }, [jobs]);

  const active = activeKey === 'new' ? null : conversations.find((item) => item.key === activeKey) || conversations[0] || null;

  useEffect(() => { threadEnd.current?.scrollIntoView({ block: 'end' }); }, [active?.key, active?.jobs.length]);

  async function startDirect(person, topic) {
    const result = await run(() => call('/api/chat-assistant/start', { recipientId: person.id, recipientName: person.name, topic }),
      { success: `Đang điều tra để chat với ${person.name}.` });
    if (result?.job) { setActiveKey(`dm:${person.id}`); setText(''); setChoices(null); setHint(''); }
  }

  async function startThread(link, topic) {
    const result = await run(() => call('/api/chat-assistant/thread', { link, topic }),
      { success: 'Đang đọc thread và điều tra bug.' });
    if (result?.job) { setActiveKey(`thread:${result.job.messageId}`); setText(''); setChoices(null); setHint(''); }
  }

  async function composeDirect(person, message, recipientId) {
    const result = await run(() => call('/api/chat-assistant/compose-direct', { person, message, recipientId }),
      { success: 'Đang chuẩn bị bản nháp để bạn duyệt.' });
    if (result?.job) {
      setActiveKey(result.job.conversationKey); setText(''); setChoices(null); setHint('');
    } else if (result?.people?.length) {
      setChoices({ kind: 'send-direct', person, message, people: result.people });
      setHint('Có nhiều người khớp. Chọn đúng người nhận bên dưới.');
    } else if (result) setHint(`Không tìm thấy “${person}” trong danh bạ Lark.`);
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current || !text.trim()) return;
    submitting.current = true;
    try {
      await submitOnce();
    } finally {
      submitting.current = false;
    }
  }

  async function submitOnce() {
    const command = parseCommand(text);
    if (command?.kind === 'send-direct') {
      await composeDirect(command.person, command.message);
      return;
    }
    if (!command) {
      const result = await run(() => call('/api/chat-assistant/ask', {
        text, agent, conversationKey: activeKey?.startsWith('web:') ? activeKey : undefined,
      }), { success: 'Đã gửi câu hỏi cho trợ lý.' });
      if (result?.job) { setActiveKey(result.job.conversationKey); setText(''); setHint(''); }
      return;
    }
    if (command.kind === 'thread') { await startThread(command.link, command.topic); return; }
    setHint('');
    const result = await call(`/api/direct/people?${new URLSearchParams({ query: command.person })}`).catch((error) => {
      toast(String(error.message || error), 'error');
      return null;
    });
    const people = result?.people || [];
    if (!people.length) { setHint(`Không tìm thấy “${command.person}” trong danh bạ.`); return; }
    const exact = people.filter((item) => item.name.toLowerCase() === command.person.toLowerCase());
    const pick = exact.length === 1 ? exact[0] : people.length === 1 ? people[0] : null;
    if (pick) { await startDirect(pick, command.topic); return; }
    setChoices({ topic: command.topic, people: people.slice(0, 8) });
  }

  async function sendDraft(job, acknowledgeUnverified) {
    const value = (drafts[job.id] ?? job.draft ?? '').trim();
    const isThread = job.type === 'thread_task';
    await run(() => call(isThread ? '/api/chat-assistant/thread-send' : '/api/chat-assistant/send',
      isThread ? { jobId: job.id, text: value, acknowledgeUnverified }
        : { jobId: job.id, recipientId: job.recipientId, text: value, acknowledgeUnverified }),
    { success: isThread ? 'Đã gửi trả lời vào thread.' : `Đã gửi cho ${job.recipientName}.` });
  }

  async function retry(job) {
    if (job.type === 'chat_task' && job.draft && !job.findings) {
      await composeDirect(job.recipientName, job.draft, job.recipientId);
      return;
    }
    if (job.type === 'assistant_chat') {
      const result = await run(() => call('/api/chat-assistant/ask', {
        text: job.question, agent: job.assistantRole === 'fullstack' ? 'developer' : 'lark',
        conversationKey: job.conversationKey,
      }), { success: 'Đang thử lại.' });
      if (result?.job) setActiveKey(result.job.conversationKey);
      return;
    }
    if (job.type === 'thread_task') {
      const link = job.link || null;
      if (!link) { toast('Dán lại link tin để chạy lại.', 'error'); return; }
      await startThread(link, job.topic || '');
      return;
    }
    await startDirect({ id: job.recipientId, name: job.recipientName }, job.topic);
  }

  return (
    <div className="assistant">
      <Panel className="conv-pane" title="Cuộc chat" description="Trao đổi với trợ lý hoặc soạn tin Lark.">
        <Button variant="ghost" onClick={() => { setActiveKey('new'); setText(''); }}>Cuộc chat mới</Button>
        {conversations.length === 0 && (
          <Empty title="Chưa có cuộc chat nào">Hỏi trợ lý về Lark hoặc các dự án công ty.</Empty>
        )}
        <ul className="conv-list">
          {conversations.map((item) => {
            const last = item.jobs[item.jobs.length - 1];
            return (
              <li key={item.key}>
                <button type="button" className={`conv ${active?.key === item.key ? 'active' : ''}`} onClick={() => setActiveKey(item.key)}>
                  <strong>{item.name}</strong>
                  <span className="muted small">{String(last.question || last.topic || last.messageText || '').slice(0, 60)}</span>
                  <span className="muted small">{formatDateTime(last.createdAt)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel className="thread-pane" title={active ? active.name : 'Trợ lý chat'}
        description={active ? `${active.jobs.length} lượt` : 'Hỏi Lark Culi hoặc Developer bằng tiếng Việt.'}>
        <div className="turns">
          {active && active.jobs.map((job) => (
            <AssistantTurn key={job.id} job={job}
              draftText={drafts[job.id] ?? job.draft ?? ''}
              onDraftChange={(value) => setDrafts((current) => ({ ...current, [job.id]: value }))}
              onSend={sendDraft}
              onRetry={() => retry(job)}
              busy={busy} />
          ))}
          <div ref={threadEnd} />
        </div>

        {choices && (
          <div className="choices" role="radiogroup" aria-label="Chọn người nhận">
            <p className="small muted">Có nhiều người khớp. Chọn đúng người nhận:</p>
            {choices.people.map((person) => (
              <button key={person.id} type="button" className="choice" disabled={busy} onClick={() => choices.kind === 'send-direct'
                ? composeDirect(choices.person, choices.message, person.id) : startDirect(person, choices.topic)}>
                <strong>{person.name}</strong>
                <span className="muted small">{[person.email, person.department].filter(Boolean).join(' · ')}</span>
              </button>
            ))}
          </div>
        )}
        {hint && <p className="warn small" role="status">{hint}</p>}

        <form className="composer-bar" onSubmit={submit}>
          <div className="agent-picker" role="group" aria-label="Chọn agent">
            {[['auto', 'Tự động'], ['lark', 'Lark Culi'], ['developer', 'Developer']].map(([value, label]) => (
              <button key={value} type="button" className={`agent-option ${agent === value ? 'selected' : ''}`}
                aria-pressed={agent === value} disabled={busy} onClick={() => setAgent(value)}>{label}</button>
            ))}
          </div>
          <textarea rows={2} value={text} onChange={(event) => setText(event.target.value)}
            placeholder="Nhắn cho trợ lý… Ví dụ: gửi cho Quốc Hugo: hello chủ nhân"
            aria-label="Tin nhắn cho trợ lý" disabled={busy}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!event.repeat) event.currentTarget.form?.requestSubmit();
            }} />
          <Button type="submit" variant="primary" icon={Send} disabled={busy || !text.trim()}>Gửi</Button>
        </form>
      </Panel>
    </div>
  );
}
