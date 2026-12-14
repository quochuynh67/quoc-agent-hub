import { useEffect, useRef, useState } from 'react';
import { go } from '../lib/route.js';
import { useHost } from '../host.jsx';
import { useToast } from './Toast.jsx';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Tách nội dung thành đoạn thường và đoạn "@Tên" khớp với người được tag (mentionedUsers).
export function splitMentions(text, users = []) {
  const value = String(text || '');
  const people = users.filter((user) => user?.id && user?.name)
    .sort((a, b) => b.name.length - a.name.length);
  if (!people.length) return [{ text: value }];
  const pattern = new RegExp(`@(${people.map((user) => escapeRegExp(user.name)).join('|')})`, 'g');
  const parts = [];
  let last = 0;
  let match;
  while ((match = pattern.exec(value))) {
    if (match.index > last) parts.push({ text: value.slice(last, match.index) });
    parts.push({ text: match[0], person: people.find((user) => user.name === match[1]) });
    last = match.index + match[0].length;
  }
  if (last < value.length) parts.push({ text: value.slice(last) });
  return parts;
}

export function MentionText({ text, users = [], selfId = null }) {
  return (
    <span className="mention-text">
      {splitMentions(text, users).map((part, index) => part.person
        ? <MentionChip key={index} person={part.person} self={part.person.id === selfId} />
        : <span key={index}>{part.text}</span>)}
    </span>
  );
}

function MentionChip({ person, self }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { call } = useHost();
  const toast = useToast();

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function saveContact() {
    setOpen(false);
    try {
      await call('/api/contacts', { id: person.id, name: person.name });
      toast(`Đã lưu contact ${person.name}`);
    } catch (error) {
      toast(String(error.message || error), 'danger');
    }
  }

  return (
    <span className="mention-chip" ref={ref}>
      <button type="button" className={`mention ${self ? 'self' : ''}`} aria-haspopup="menu"
        aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        @{self ? `${person.name} (bạn)` : person.name}
      </button>
      {open && (
        <span className="mention-menu" role="menu">
          <button type="button" role="menuitem"
            onClick={() => { setOpen(false); go(`direct?q=${encodeURIComponent(person.name)}`); }}>
            Nhắn tin riêng
          </button>
          <button type="button" role="menuitem" onClick={saveContact}>Lưu contact</button>
        </span>
      )}
    </span>
  );
}
