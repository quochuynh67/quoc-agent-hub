import { useEffect, useState } from 'react';

export const PAGES = ['today', 'inbox', 'direct', 'assistant', 'system'];

// Hash routes keep each page linkable: #/inbox?job=…, #/system/sources.
export function parseHash(hash) {
  const raw = (hash || '').replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const [page, section] = path.split('/');
  return {
    page: PAGES.includes(page) ? page : 'today',
    section: section || null,
    params: Object.fromEntries(new URLSearchParams(query)),
  };
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function go(path) {
  window.location.hash = `#/${path}`;
}
