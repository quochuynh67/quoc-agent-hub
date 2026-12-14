import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';

export function Panel({ eyebrow, title, description, actions, children, className = '', id }) {
  return (
    <section className={`panel ${className}`} id={id}>
      {(eyebrow || title || actions) && (
        <header className="panel-head">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            {title && <h2>{title}</h2>}
            {description && <p className="muted">{description}</p>}
          </div>
          {actions && <div className="panel-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Badge({ tone = 'muted', icon: Icon, children, title }) {
  return (
    <span className={`badge ${tone}`} title={title}>
      {Icon && <Icon size={13} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Button({ variant = 'secondary', icon: Icon, children, className = '', ...props }) {
  return (
    <button type="button" className={`btn ${variant} ${className}`} {...props}>
      {Icon && <Icon size={16} aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}

export function Switch({ checked, onChange, disabled, label, description }) {
  const id = useId();
  return (
    <div className={`switch-row ${disabled ? 'is-disabled' : ''}`}>
      <div>
        <label htmlFor={id} className="switch-label">{label}</label>
        {description && <p className="muted small">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        className={`switch ${checked ? 'on' : ''}`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="knob" />
      </button>
    </div>
  );
}

export function Segmented({ label, options, value, onChange, disabled }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={value === option.value ? 'active' : ''}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && <span className="count">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children, htmlFor }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function Empty({ title, children, icon: Icon }) {
  return (
    <div className="empty">
      {Icon && <Icon size={22} aria-hidden="true" />}
      <p className="empty-title">{title}</p>
      {children && <p className="muted small">{children}</p>}
    </div>
  );
}

export function Dialog({ open, title, onClose, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <header className="dialog-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="dialog-body">{children}</div>
        <footer className="dialog-foot">{footer}</footer>
      </div>
    </div>
  );
}

export function Stat({ label, value, tone, href, onClick }) {
  const inner = (
    <>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </>
  );
  if (href) return <a href={href} className={`stat stat-link ${tone || ''}`} aria-label={`${label}: ${value}`}>{inner}</a>;
  if (onClick) return <button type="button" onClick={onClick} className={`stat stat-link ${tone || ''}`} aria-label={`${label}: ${value}`}>{inner}</button>;
  return <div className={`stat ${tone || ''}`}>{inner}</div>;
}
