import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Pause, Play, RadioTower, Radar } from 'lucide-react';
import { useHost } from '../host.jsx';
import { go } from '../lib/route.js';
import { severityOf } from '../lib/readiness.js';
import { countdown, formatDateTime, isToday } from '../lib/format.js';
import { Badge, Button, Empty, Panel, Stat } from '../components/ui.jsx';
import Brain from '../components/Brain.jsx';
import { JobSummary } from './Inbox.jsx';

function scanLine(scan, now) {
  if (scan.status === 'disabled') return 'Chưa có nguồn công việc';
  if (scan.status === 'running') return 'Đang quét nguồn công việc…';
  if (scan.paused) return 'Đã tạm dừng quét định kỳ';
  const remaining = countdown(scan.nextScanAt, now);
  return remaining ? `Lượt quét tiếp theo sau ${remaining}` : 'Đang chờ lượt quét tiếp theo';
}

function ScanCard() {
  const { snapshot, run, busy, call } = useHost();
  const scan = snapshot.scan || {};
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const paused = scan.paused === true;
  const disabled = scan.status === 'disabled';
  const running = scan.status === 'running';
  return (
    <Panel
      eyebrow="Nguồn công việc · quét định kỳ"
      title="Theo dõi tin được tag và báo bug"
      actions={
        <>
          <Button
            icon={paused ? Play : Pause}
            onClick={() => run(() => call('/api/scan/pause', { paused: !paused }), { success: paused ? 'Đã tiếp tục quét.' : 'Đã tạm dừng quét.' })}
            disabled={busy || disabled}
          >
            {paused ? 'Tiếp tục quét' : 'Tạm dừng quét'}
          </Button>
          <Button icon={Radar} onClick={() => run(() => call('/api/scan', {}), { success: 'Đã bắt đầu quét.' })} disabled={busy || running || disabled}>
            Quét ngay
          </Button>
        </>
      }
    >
      <p className="scan-line"><RadioTower size={16} aria-hidden="true" /> {scanLine(scan, now)}</p>
      <p className="muted small">
        Lần quét cuối: {scan.lastScanAt ? formatDateTime(scan.lastScanAt) : 'chưa có'}
        {scan.error ? ` · Lỗi gần nhất: ${scan.error}` : ''}
      </p>
    </Panel>
  );
}

function PipelineCard({ snapshot, jobs }) {
  const scan = snapshot.scan || {};
  const automation = snapshot.automation || {};
  const workspace = snapshot.workspace || {};
  const cli = snapshot.cli || [];
  const connections = snapshot.connections || [];
  const lark = connections.find((item) => item.id === 'lark_personal');
  const slack = connections.find((item) => item.id === 'slack');
  const primary = snapshot.modelPolicy?.codingPrimary || 'claude';
  const readyAi = cli.filter((item) => ['claude', 'codex'].includes(item.id) && item.status === 'ready').map((item) => item.name);
  const repoCount = (workspace.repos || []).length + (workspace.gitlabRepos || []).length;
  const sources = (snapshot.analysisSources || []).filter((item) => item.enabled).length;
  const active = jobs.filter((job) => job.status === 'running' || job.status === 'queued').length;
  const steps = [
    { title: 'Tin đi vào', tone: lark?.connected ? 'ok' : 'warn', status: lark?.connected ? 'Lark đã kết nối' : 'Lark cần kiểm tra',
      detail: `Slack: ${slack?.connected ? 'đã kết nối' : 'chưa kết nối'}`, go: 'inbox', action: 'Xem tin' },
    { title: 'Phát hiện việc', tone: scan.paused ? 'warn' : 'ok', status: scan.paused ? 'Đã dừng quét' : 'Đang theo dõi',
      detail: `Tự phân tích: ${automation.autoAnalyze ? 'bật' : 'tắt'}`, go: 'overall', action: null },
    { title: 'Tìm bằng chứng', tone: repoCount || sources ? 'info' : 'warn', status: `${repoCount} repo · ${sources} nguồn CLI bật`,
      detail: workspace.root ? `Thư mục: ${workspace.root}` : 'Chưa chọn thư mục repo', go: 'system/code', action: 'Cấu hình nguồn' },
    { title: 'Suy luận & kiểm chứng', tone: readyAi.length ? 'ok' : 'warn', status: `${primary === 'claude' ? 'Claude' : 'Codex'} là agent chính`,
      detail: readyAi.length ? `Sẵn sàng: ${readyAi.join(', ')}` : 'Chưa có CLI AI sẵn sàng', go: 'system/ai', action: 'Điều phối AI' },
    { title: 'Phản hồi', tone: automation.autoReply ? 'ok' : 'warn', status: automation.autoReply ? 'Tự trả lời đang bật' : 'Tự trả lời đang tắt',
      detail: `${active} job đang chạy`, go: 'system/automation', action: 'Tự động hóa' },
  ];
  return (
    <Panel eyebrow="Luồng xử lý" title="Từ tin báo đến phản hồi" description="Mỗi bước hiển thị trạng thái thật. Chỉnh sửa ở đúng mục của bước đó.">
      <ol className="pipeline">
        {steps.map((step, index) => (
          <li key={step.title} className={`step ${step.tone}`}>
            <span className="step-index">{index + 1}</span>
            <div className="step-body">
              <strong>{step.title}</strong>
              <span className="step-status">{step.status}</span>
              <span className="muted small">{step.detail}</span>
              {step.action && (
                <a className="link" href={`#/${step.go}`}>{step.action} <ArrowRight size={13} aria-hidden="true" /></a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function AttentionCard({ snapshot }) {
  const errors = snapshot.errors || [];
  const required = (snapshot.hostRequirements || []).filter((item) => ['red', 'yellow'].includes(severityOf(item)));
  const interrupted = (snapshot.incidents || []).filter((item) => item.state === 'needs_attention');
  if (!errors.length && !required.length && !interrupted.length) return null;
  return (
    <Panel className="attention" title="Cần chú ý">
      <ul className="plain-list">
        {required.map((item) => (
          <li key={item.id || item.name}>
            <span className={`dot ${severityOf(item)}`} aria-hidden="true" /> <strong>{item.name}:</strong> {item.hint || item.detail || 'chưa sẵn sàng'}
            <a className="link" href={`#/system/${item.target || 'connections'}`}>Mở mục cài đặt</a>
          </li>
        ))}
        {errors.map((text, index) => (
          <li key={`error-${index}`}><AlertTriangle size={15} aria-hidden="true" /> {text}</li>
        ))}
        {interrupted.slice(0, 5).map((item) => (
          <li key={item.key}><AlertTriangle size={15} aria-hidden="true" />
            <strong>{item.targetName || item.source}:</strong> {item.reason || 'Việc cần kiểm tra lại'}
            <a className="link" href={item.jobId ? `#/inbox?job=${encodeURIComponent(item.jobId)}` : '#/inbox'}>Mở tin</a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function KnowledgeCard({ nodes }) {
  const [focus, setFocus] = useState(null);
  const active = nodes.filter((node) => node.state === 'on').length;
  const selected = nodes.find((node) => node.id === focus);
  return (
    <Panel
      eyebrow="Bộ não AI assistant"
      title={`${active} / ${nodes.length} nguồn đang được đọc`}
      description="Mỗi neuron là một nguồn. Neuron sáng là nguồn đang được đọc khi phân tích. Bấm neuron để xem chi tiết."
      actions={<Button onClick={() => go('system/sources')}>Quản lý nguồn CLI</Button>}
    >
      <Brain nodes={nodes} activeId={focus} onSelect={setFocus} />
      <div className="node-detail" aria-live="polite">
        {selected ? (
          <>
            <strong>{selected.name}</strong>
            <Badge tone={selected.state === 'on' ? 'ok' : selected.state === 'error' ? 'warn' : 'muted'}>
              {selected.state === 'on' ? 'Đang đọc' : selected.state === 'error' ? 'Lỗi' : 'Đang tắt'}
            </Badge>
            <span className="muted small">{selected.subtitle} · {selected.detail}</span>
          </>
        ) : (
          <span className="muted small">Chọn một neuron để xem nguồn đó.</span>
        )}
      </div>
    </Panel>
  );
}

function ActivityCard({ jobs }) {
  const recent = jobs.slice(0, 8);
  return (
    <Panel id="activity" eyebrow="Hoạt động" title="Agent gần đây" description="Bấm một phiên để mở kết quả đầy đủ.">
      {recent.length === 0 && <Empty title="Chưa có phiên agent nào">Khi bạn phân tích một tin hoặc giao bug, kết quả sẽ hiện ở đây.</Empty>}
      <div className="job-list">
        {recent.map((job) => <JobSummary key={job.id} job={job} />)}
      </div>
    </Panel>
  );
}

export default function TodayPage({ nodes }) {
  const { snapshot, jobs } = useHost();
  const messages = snapshot.messages || [];
  const tasks = snapshot.tasks || [];
  const today = messages.filter((item) => isToday(item.time));
  const tagged = messages.filter((item) => item.mentionsMe === true).length;
  const bugs = messages.filter((item) => item.isBug === true).length;
  const due = tasks.filter((item) => isToday(item.due)).length;
  const running = jobs.filter((job) => job.status === 'running' || job.status === 'queued').length;
  return (
    <div className="stack">
      <nav className="stats" aria-label="Thống kê nhanh">
        <Stat label="Tin hôm nay" value={today.length} href="#/inbox" />
        <Stat label="Tag bạn" value={tagged} tone={tagged ? 'warn' : ''} href="#/inbox?filter=mention" />
        <Stat label="Báo bug" value={bugs} tone={bugs ? 'danger' : ''} href="#/inbox?filter=bug" />
        <Stat label="Việc đến hạn" value={due} href="#/inbox?tab=tasks" />
        <Stat label="Agent đang chạy" value={running} tone={running ? 'ok' : ''} onClick={() => document.getElementById('activity')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
      </nav>
      <AttentionCard snapshot={snapshot} />
      <div className="grid-2">
        <ScanCard />
        <PipelineCard snapshot={snapshot} jobs={jobs} />
      </div>
      <KnowledgeCard nodes={nodes} />
      <ActivityCard jobs={jobs} />
    </div>
  );
}
