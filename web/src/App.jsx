import React, { useMemo } from 'react';
import { Hexagon, Plug } from 'lucide-react';
import { HostProvider, useHost } from './host.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { Button } from './components/ui.jsx';
import Shell from './components/Shell.jsx';
import { useRoute } from './lib/route.js';
import { knowledgeNodes } from './lib/knowledge.js';
import TodayPage from './pages/Today.jsx';
import InboxPage from './pages/Inbox.jsx';
import DirectPage from './pages/Direct.jsx';
import AssistantPage from './pages/Assistant.jsx';
import SystemPage from './pages/System.jsx';
import { requirementSeverity, severityOf } from './lib/readiness.js';

const TITLES = {
  overall: 'Overall',
  inbox: 'Việc cần xử lý',
  direct: 'Nhắn tin riêng',
  assistant: 'Trợ lý chat',
  system: 'Hệ thống',
};

function ConnectScreen() {
  const { connectLocal, busy, error, setToken, token } = useHost();
  return (
    <div className="connect">
      <div className="connect-card">
        <span className="brand-mark large"><Hexagon size={22} aria-hidden="true" /></span>
        <h1>Kết nối Agent Hub</h1>
        <p className="muted">Agent Hub chạy trên máy host. Nếu bạn đang dùng trên chính máy đó, bấm kết nối để lấy token tự động.</p>
        <Button variant="primary" icon={Plug} onClick={connectLocal} disabled={busy}>
          {busy ? 'Đang kết nối…' : 'Kết nối máy host trên máy này'}
        </Button>
        <details className="advanced">
          <summary>Máy host ở nơi khác</summary>
          <label className="field">
            <span>Access token</span>
            <input type="password" value={token} onChange={(event) => setToken(event.target.value.trim())} autoComplete="off" />
          </label>
          <p className="hint">Dùng URL HTTPS của host trong phần Hệ thống → Kết nối sau khi vào.</p>
        </details>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </div>
  );
}

function Workspace() {
  const route = useRoute();
  const host = useHost();
  const { snapshot, jobs, error } = host;
  const messages = snapshot?.messages || [];
  const attention = messages.filter((item) => item.selfTest !== true).length;
  const nodes = useMemo(() => knowledgeNodes(snapshot), [snapshot]);
  const requirements = snapshot?.hostRequirements || [];
  const severity = requirementSeverity(requirements);
  const redCount = requirements.filter((item) => severityOf(item) === 'red').length;
  const yellowCount = requirements.filter((item) => severityOf(item) === 'yellow').length;
  const running = jobs.filter((job) => job.status === 'running' || job.status === 'queued').length;
  const badges = {
    inbox: attention ? { value: attention, tone: 'info' } : null,
    system: redCount || yellowCount || error
      ? { value: redCount || yellowCount || '!', tone: redCount ? 'bad' : 'warn' } : null,
    overall: running ? { value: running, tone: 'ok' } : null,
  };
  if (!snapshot) return <ConnectScreen />;
  const page = route.page;
  return (
    <Shell page={page} badges={badges} title={TITLES[page]}>
      {error && <p className="banner error" role="alert">{error}</p>}
      {page === 'overall' && <TodayPage nodes={nodes} />}
      {page === 'inbox' && <InboxPage params={route.params} />}
      {page === 'direct' && <DirectPage params={route.params} />}
      {page === 'assistant' && <AssistantPage />}
      {page === 'system' && <SystemPage section={route.section} nodes={nodes}
        requirements={requirements} severity={severity} />}
    </Shell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <HostProvider>
        <Workspace />
      </HostProvider>
    </ToastProvider>
  );
}
