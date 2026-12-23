import { useEffect, useState } from 'react';

export const PAGES = ['overall', 'inbox', 'direct', 'assistant', 'system'];

export function canonicalHash(hash) {
  return String(hash || '').replace(/^#\/today(?=\/|\?|$)/, '#/overall');
}

// Hash routes keep each page linkable: #/inbox?job=…, #/system/sources.
export function parseHash(hash) {
  const raw = canonicalHash(hash).replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const [page, section] = path.split('/');
  return {
    page: PAGES.includes(page) ? page : 'overall',
    section: section || null,
    params: Object.fromEntries(new URLSearchParams(query)),
  };
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      const canonical = canonicalHash(window.location.hash);
      if (canonical !== window.location.hash) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${canonical}`);
      }
      setRoute(parseHash(canonical));
    };
    onChange();
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function go(path) {
  window.location.hash = `#/${path}`;
}
