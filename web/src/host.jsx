import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, checkEndpoint, getEndpoint, localPairToken, saveEndpoint } from './lib/api.js';
import { useToast } from './components/Toast.jsx';

const HostContext = createContext(null);
const TOKEN_KEY = 'agentHubToken';

function readToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

export function HostProvider({ children }) {
  const toast = useToast();
  const [endpoint, setEndpointState] = useState(getEndpoint);
  const [token, setTokenState] = useState(readToken);
  const [snapshot, setSnapshot] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const live = useRef({ endpoint, token });
  live.current = { endpoint, token };
  const repairing = useRef(false);

  const setToken = useCallback((value) => {
    setTokenState(value);
    try { sessionStorage.setItem(TOKEN_KEY, value); } catch { /* storage may be blocked */ }
  }, []);

  const setEndpoint = useCallback((value) => {
    const origin = checkEndpoint(value);
    saveEndpoint(origin);
    setEndpointState(origin);
  }, []);

  const call = useCallback((path, body, options) => {
    const { endpoint: base, token: key } = live.current;
    return api(base, key, path, { body, ...options });
  }, []);

  const refresh = useCallback(async ({ fresh = false, quiet = false } = {}) => {
    const { token: key } = live.current;
    if (!key) return;
    if (!quiet) setBusy(true);
    try {
      const [nextSnapshot, nextJobs] = await Promise.all([
        call(fresh ? '/api/snapshot?refresh=1' : '/api/snapshot'),
        call('/api/jobs'),
      ]);
      setSnapshot(nextSnapshot);
      setJobs(nextJobs.jobs || []);
      setUpdatedAt(new Date());
      setError('');
    } catch (err) {
      const message = String(err.message || err);
      // The local host issues a new token after a restart: re-pair once instead of showing a dead screen.
      if (/unauthorized|401/i.test(message) && !repairing.current && /127\.0\.0\.1|localhost/.test(live.current.endpoint)) {
        repairing.current = true;
        try {
          const key = await localPairToken();
          live.current = { ...live.current, token: key };
          setToken(key);
        } catch (pairErr) {
          setError(String(pairErr.message || pairErr));
        } finally {
          repairing.current = false;
        }
        return;
      }
      setError(message);
    } finally {
      if (!quiet) setBusy(false);
    }
  }, [call, setToken]);

  // Once a new token is in place, load state with it.
  useEffect(() => {
    if (token) refresh({ quiet: true });
  }, [token, refresh]);

  // Runs a host action, then reloads state. Errors become toasts, not page takeovers.
  const run = useCallback(async (action, { success } = {}) => {
    setBusy(true);
    try {
      const result = await action();
      if (success) toast(typeof success === 'function' ? success(result) : success);
      await refresh({ quiet: true });
      return result;
    } catch (err) {
      toast(String(err.message || err), 'error');
      return null;
    } finally {
      setBusy(false);
    }
  }, [refresh, toast]);

  const connectLocal = useCallback(async () => {
    setBusy(true);
    try {
      const key = await localPairToken();
      setEndpoint('http://127.0.0.1:8787');
      setToken(key);
      live.current = { endpoint: 'http://127.0.0.1:8787', token: key };
      await refresh({ quiet: true });
      toast('Đã kết nối máy host trên máy này.');
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setBusy(false);
    }
  }, [refresh, setEndpoint, setToken, toast]);

  useEffect(() => {
    if (token) { refresh(); return undefined; }
    connectLocal();
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!token) return undefined;
    const timer = setInterval(() => refresh({ quiet: true }), 20000);
    return () => clearInterval(timer);
  }, [token, refresh]);

  const value = useMemo(() => ({
    endpoint, setEndpoint, token, setToken, connectLocal, snapshot, jobs, error, busy,
    updatedAt, refresh, run, call,
  }), [endpoint, setEndpoint, token, setToken, connectLocal, snapshot, jobs, error, busy, updatedAt, refresh, run, call]);

  return <HostContext.Provider value={value}>{children}</HostContext.Provider>;
}

export const useHost = () => useContext(HostContext);
