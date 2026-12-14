import React, { useEffect, useState } from 'react';
import { Check, FileText, Search, Send, Sparkles } from 'lucide-react';
import { useHost } from '../host.jsx';
import { Badge, Button, Dialog, Empty, Field, Panel } from '../components/ui.jsx';

const STEPS = ['Chọn người nhận', 'Soạn với AI', 'Duyệt & gửi'];

function Stepper({ current }) {
  return (
    <ol className="stepper" aria-label="Tiến trình gửi tin riêng">
      {STEPS.map((label, index) => (
        <li key={label} className={index < current ? 'done' : index === current ? 'current' : ''} aria-current={index === current ? 'step' : undefined}>
          <span className="step-dot">{index < current ? <Check size={14} aria-hidden="true" /> : index + 1}</span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

export default function DirectPage({ params }) {
  const { snapshot, jobs, call, run, busy, refresh } = useHost();
  const [search, setSearch] = useState('');
  const [people, setPeople] = useState([]);
  const [searched, setSearched] = useState(false);
  const [recentOnly, setRecentOnly] = useState(false);
  const [recipientId, setRecipientId] = useState(null);
  const [instruction, setInstruction] = useState('');
  const [path, setPath] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [draftJobId, setDraftJobId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [intro, setIntro] = useState('');
  const [confirm, setConfirm] = useState(false);

  const person = people.find((item) => item.id === recipientId) || null;
  const draftJob = jobs.find((item) => item.id === draftJobId) || null;
  const bothDocuments = path.trim() && markdown.trim();
  const documentInput = { ...(path.trim() ? { markdownPath: path.trim() } : {}), ...(markdown.trim() ? { markdownText: markdown } : {}) };
  const sourceChanged = preview && (path.trim() ? preview.source !== path.trim() : preview.text !== markdown);
  const ready = draftJob?.status === 'completed' && draftJob?.review?.approved === true;
  const sent = Boolean(draftJob?.sentAt);
  const current = !person ? 0 : !draftJob || !ready ? 1 : 2;
  const connection = (snapshot.connections || []).find((item) => item.id === 'lark_personal');

  // Bấm tên trong tin (Nhắn tin riêng) mở đúng tìm kiếm người này.
  useEffect(() => {
    if (params.q) setSearch(params.q);
  }, [params.q]);

  useEffect(() => {
    if (params.q && search === params.q && !searched) findPeople();
  }, [search, params.q]); // eslint-disable-line react-hooks/exhaustive-deps

  // A pending draft from the activity list reopens at the send step.
  useEffect(() => {
    if (!params.job) return;
    const job = jobs.find((item) => item.id === params.job);
    if (job?.type !== 'direct_draft') return;
    setDraftJobId(job.id);
    setRecipientId(job.recipientId ? String(job.recipientId) : null);
    setIntro(String(job.draft || ''));
  }, [params.job, jobs]);

  // While a draft is being written, refresh faster so the send step appears promptly.
  useEffect(() => {
    if (!draftJob || draftJob.status === 'completed' || draftJob.status === 'failed') return undefined;
    const timer = setInterval(() => refresh({ quiet: true }), 3000);
    return () => clearInterval(timer);
  }, [draftJob?.status, draftJobId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the intro in sync with the completed draft until the user edits it.
  useEffect(() => {
    if (draftJob?.status === 'completed' && !intro && draftJob.draft) setIntro(String(draftJob.draft));
  }, [draftJob?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function findPeople() {
    await run(async () => {
      const result = await call(`/api/direct/people?${new URLSearchParams({ query: search.trim() })}`);
      setPeople(result.people || []);
      setRecentOnly(result.recentOnly === true);
      setSearched(true);
      setRecipientId(null);
      setDraftJobId(null);
      setPreview(null);
    });
  }

  async function draftWithAi() {
    await run(async () => {
      const nextPreview = await call('/api/direct/preview', documentInput);
      const result = await call('/api/direct/draft', { recipientId, instruction: instruction.trim(), ...documentInput });
      setPreview(nextPreview);
      setDraftJobId(String(result.job.id));
      setIntro('');
    }, { success: 'Đang soạn lời nhắn. Bạn có thể đợi ở đây.' });
  }

  async function sendDocument() {
    setConfirm(false);
    await run(async () => {
      await call('/api/direct/send', {
        recipientId, draftJobId, expectedHash: draftJob.documentHash, intro: intro.trim(), ...documentInput,
      });
    }, { success: `Đã gửi tài liệu cho ${person?.name || 'người nhận'}.` });
  }

  const canDraft = Boolean(recipientId) && !bothDocuments && (path.trim() || markdown.trim()) && !busy;
  const canSend = ready && preview && !sourceChanged && !bothDocuments && !sent && intro.trim() && !busy;

  return (
    <div className="direct">
      <Stepper current={current} />

      <Panel eyebrow="Bước 1" title="Tìm người nhận" description="Tìm contact trong công ty. Để trống để xem danh sách gợi ý.">
        <div className="search-row">
          <Field label="Tên hoặc email" htmlFor="direct-search">
            <input id="direct-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ví dụ: Kane hoặc name@company.com" />
          </Field>
          <Button variant="primary" icon={Search} onClick={findPeople} disabled={busy || !snapshot}>
            {search.trim() ? 'Tìm người nhận' : 'Xem contact'}
          </Button>
        </div>
        {!connection?.connected && <p className="hint">Lark cá nhân chưa kết nối. Kiểm tra trong Hệ thống → Kết nối.</p>}
        {searched && people.length === 0 && <Empty title="Không tìm thấy người phù hợp">Thử tên đầy đủ hoặc email.</Empty>}
        {searched && people.length > 0 && (
          <p className="muted small">
            {recentOnly
              ? `Chỉ xem được ${people.length} người đã chat gần đây. Tìm theo tên để xem thêm.`
              : `${people.length} kết quả (tối đa 20 người).`}
          </p>
        )}
        <ul className="person-list" role="radiogroup" aria-label="Người nhận">
          {people.map((item) => (
            <li key={item.id}>
              <button type="button" role="radio" aria-checked={recipientId === item.id}
                className={recipientId === item.id ? 'active' : ''}
                onClick={() => { setRecipientId(item.id); setDraftJobId(null); setPreview(null); setIntro(''); }}>
                <span className="radio-dot" aria-hidden="true" />
                <span className="person-main">
                  <strong>{item.name}</strong>
                  <span className="muted small">{[item.email, item.department, item.chatHint].filter(Boolean).join(' · ')}</span>
                </span>
                {item.hasChatted && <Badge tone="ok">Đã từng chat</Badge>}
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      {person && (
        <Panel eyebrow="Bước 2" title={`Soạn gửi cho ${person.name}`} description="Chọn một tài liệu Markdown trên host hoặc dán nội dung. Chỉ dùng một nguồn.">
          <div className="grid-2">
            <Field label="Đường dẫn file .md trên host" htmlFor="direct-path" hint="Đường dẫn phải nằm trong thư mục repo đã cho phép.">
              <input id="direct-path" value={path} onChange={(event) => setPath(event.target.value)} placeholder="/path/to/repo/docs/guide.md" />
            </Field>
            <Field label="Hoặc dán Markdown" htmlFor="direct-md">
              <textarea id="direct-md" rows={4} value={markdown} onChange={(event) => setMarkdown(event.target.value)} placeholder="# Tài liệu…" />
            </Field>
          </div>
          {bothDocuments && <p className="warn small">Chỉ dùng một nguồn: file trên host hoặc nội dung dán.</p>}
          <Field label="Bạn muốn làm gì?" htmlFor="direct-instruction">
            <input id="direct-instruction" value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="Ví dụ: gửi tài liệu này cho Quốc, kèm lời nhắn ngắn" />
          </Field>
          <div className="row-actions">
            <Button variant="primary" icon={Sparkles} onClick={draftWithAi} disabled={!canDraft}>Soạn lời nhắn với AI</Button>
          </div>
        </Panel>
      )}

      {draftJob && (
        <Panel eyebrow="Bước 3" title="Duyệt và gửi"
          actions={<Badge tone={sent ? 'ok' : draftJob.status === 'failed' ? 'danger' : draftJob.status === 'completed' ? 'warn' : 'info'}>
            {sent ? 'Đã gửi trong Lark' : draftJob.status === 'completed' ? 'Đã duyệt · chưa gửi' : draftJob.status === 'failed' ? 'Soạn lỗi' : 'AI đang soạn'}
          </Badge>}>
          <p className="muted small">{draftJob.contextNote || ''}</p>
          {draftJob.status === 'failed' && <p className="error-text prewrap">{draftJob.output}</p>}
          {draftJob.status === 'completed' && !ready && (
            <p className="warn small">Bản nháp chưa qua kiểm chứng, nên chưa thể gửi. Xem lý do bên dưới hoặc soạn lại.</p>
          )}
          {ready && !preview && (
            <p className="warn small">Bản nháp đã duyệt, nhưng trang này chưa có nội dung tài liệu. Hãy dán lại tài liệu để gửi.</p>
          )}
          {ready && preview && (
            <>
              <Field label="Lời nhắn đi kèm" htmlFor="direct-intro" hint="Có thể chỉnh sửa trước khi gửi.">
                <textarea id="direct-intro" rows={4} value={intro} onChange={(event) => setIntro(event.target.value)} />
              </Field>
              <div className="doc-preview">
                <p className="eyebrow"><FileText size={13} aria-hidden="true" /> Tài liệu sẽ gửi</p>
                <p className="small muted">{preview.source} · {String(preview.text || '').length} ký tự</p>
                <pre className="doc-text">{String(preview.text || '').slice(0, 1200)}{String(preview.text || '').length > 1200 ? '\n…' : ''}</pre>
              </div>
              {sourceChanged && <p className="warn small">Tài liệu đã đổi. Hãy soạn lại để gửi phiên bản mới.</p>}
              {sent && <p className="ok small">Đã gửi tin riêng. Không thể gửi trùng bản nháp này.</p>}
              {!sent && <p className="hint">AI chỉ soạn bản nháp. Tài liệu chỉ được gửi sau khi bạn xác nhận nội dung.</p>}
              <div className="row-actions">
                <Button variant="primary" icon={Send} onClick={() => setConfirm(true)} disabled={!canSend}>Gửi tài liệu cho {person.name}</Button>
              </div>
            </>
          )}
        </Panel>
      )}

      <Dialog open={confirm} title="Xác nhận gửi tin riêng" onClose={() => setConfirm(false)}
        footer={<><Button onClick={() => setConfirm(false)}>Hủy</Button><Button variant="primary" icon={Send} onClick={sendDocument} disabled={busy}>Gửi tin riêng trong Lark</Button></>}>
        <dl className="confirm">
          <dt>Người gửi</dt><dd>{connection?.detail || 'Lark cá nhân'}</dd>
          <dt>Người nhận</dt><dd>{person?.name} · {person?.email || person?.id}</dd>
          <dt>Tài liệu</dt><dd>{preview?.source}</dd>
        </dl>
        <p className="prewrap confirm-text">{`${intro.trim()}\n\n---\n\n${preview?.text || ''}`.slice(0, 1500)}</p>
      </Dialog>
    </div>
  );
}
