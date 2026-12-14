import React from 'react';
import { Bot, Inbox, LayoutDashboard, RefreshCw, Send, SlidersHorizontal, Hexagon } from 'lucide-react';
import { useHost } from '../host.jsx';
import { go } from '../lib/route.js';
import { formatTime } from '../lib/format.js';

const NAV = [
  { id: 'today', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'inbox', label: 'Việc cần xử lý', icon: Inbox },
  { id: 'direct', label: 'Nhắn tin riêng', icon: Send },
  { id: 'assistant', label: 'Trợ lý chat', icon: Bot },
  { id: 'system', label: 'Hệ thống', icon: SlidersHorizontal },
];

export default function Shell({ page, badges, title, children }) {
  const { snapshot, error, busy, updatedAt, refresh } = useHost();
  const connected = Boolean(snapshot) && !error;
  const lark = (snapshot?.connections || []).find((item) => item.id === 'lark_personal');
  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Điều hướng chính">
        <div className="brand">
          <span className="brand-mark"><Hexagon size={18} aria-hidden="true" /></span>
          <div>
            <strong>Agent Hub</strong>
            <span className="muted small">Trạm làm việc AI</span>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((item) => {
            const Icon = item.icon;
            const count = badges?.[item.id];
            return (
              <a
                key={item.id}
                href={`#/${item.id}`}
                className={page === item.id ? 'active' : ''}
                aria-current={page === item.id ? 'page' : undefined}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
                {count ? <span className={`nav-count ${count.tone || ''}`}>{count.value}</span> : null}
              </a>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <span className={`status-dot ${connected ? 'ok' : 'bad'}`} aria-hidden="true" />
          <span className="small">{connected ? 'Host đang hoạt động' : 'Chưa kết nối host'}</span>
          {lark && <span className="small muted">Lark: {lark.connected ? 'sẵn sàng' : 'cần kiểm tra'}</span>}
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div>
            <p className="eyebrow">{NAV.find((item) => item.id === page)?.label}</p>
            <h1>{title}</h1>
          </div>
          <div className="topbar-actions">
            {updatedAt && <span className="muted small">Cập nhật {formatTime(updatedAt)}</span>}
            <button
              type="button"
              className="btn secondary"
              onClick={() => refresh({ fresh: true })}
              disabled={busy}
              aria-label="Làm mới trạng thái"
            >
              <RefreshCw size={16} aria-hidden="true" className={busy ? 'spin' : ''} />
              <span>Làm mới</span>
            </button>
          </div>
        </header>
        <nav className="tabbar" aria-label="Điều hướng nhanh">
          {NAV.map((item) => (
            <button key={item.id} type="button" className={page === item.id ? 'active' : ''} onClick={() => go(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
