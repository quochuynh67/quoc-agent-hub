export function quotaErrorKind(error) {
  const text = String(error?.message || error || '').toLowerCase();
  if (/99991403|quota|usage limit|rate.?limit|too many requests|\b429\b|credit.*exhaust|billing limit|hết hạn mức|hết lượt/.test(text)) {
    return 'limited';
  }
  return null;
}

export function normalizeQuotaProbe(raw) {
  if (!raw || !/^[a-z0-9][a-z0-9:_-]{0,79}$/i.test(raw.id || '') ||
      typeof raw.command !== 'string' || !raw.command.trim() ||
      raw.command.length > 500 || /[\r\n\0]/.test(raw.command) ||
      !Array.isArray(raw.args || []) || (raw.args || []).length > 30 ||
      (raw.args || []).some(arg => typeof arg !== 'string' ||
        arg.length > 2000 || arg.includes('\0'))) {
    throw new Error('Cấu hình quota probe không hợp lệ');
  }
  return { id: raw.id, name: String(raw.name || raw.id).slice(0, 80),
    kind: String(raw.kind || 'other').slice(0, 40),
    command: raw.command, args: raw.args || [], enabled: raw.enabled !== false };
}

export function parseQuotaReport(output) {
  const value = JSON.parse(String(output || '').trim());
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Quota probe phải xuất JSON object');
  }
  const number = key => value[key] == null ? null : Number(value[key]);
  const remaining = number('remaining');
  const limit = number('limit');
  const used = number('used');
  if ([remaining, limit, used].some(item => item != null &&
      (!Number.isFinite(item) || item < 0)) ||
      (remaining == null && (limit == null || used == null))) {
    throw new Error('Quota probe cần remaining hoặc cả limit và used hợp lệ');
  }
  const resetAt = value.resetAt == null ? null : new Date(value.resetAt).toISOString();
  const available = remaining ?? (limit != null && used != null
    ? Math.max(0, limit - used) : null);
  return { remaining: available, limit, used,
    unit: String(value.unit || 'lượt').slice(0, 30), resetAt,
    status: available === 0 ? 'limited' : 'measured' };
}

export function quotaRows({ connections = [], cli = [], gitlabRepos = [],
  analysisSources = [], inboxErrorsBySource = {}, providerFailures = {},
  probeResults = {} } = {}) {
  const rows = [];
  const add = (id, name, kind, state, detail = '', checkedAt = null) => {
    const probe = probeResults[id];
    const quota = probe?.status === 'measured' || probe?.status === 'limited'
      ? probe : null;
    const detected = quotaErrorKind(detail);
    rows.push({ id, name, kind,
      status: state === 'disabled' ? 'disabled' :
        detected ? 'limited' : quota?.status || state,
      detail: detected ? String(detail).slice(0, 240) :
        probe?.detail || String(detail).slice(0, 240),
      checkedAt: probe?.checkedAt || checkedAt,
      ...(quota ? { remaining: quota.remaining, limit: quota.limit,
        used: quota.used, unit: quota.unit, resetAt: quota.resetAt } : {}) });
  };
  for (const item of connections) {
    add(item.id, item.name || item.id, 'work',
      item.connected ? 'unknown' : 'unavailable',
      (inboxErrorsBySource[item.id] || []).join(' · ') ||
        (!item.connected ? item.detail || '' : ''));
    if (item.appId) rows.at(-1).appId = item.appId;
    if (item.profile) rows.at(-1).profile = item.profile;
  }
  for (const item of cli) {
    const failure = providerFailures[item.id];
    add(item.id, item.name || item.id, 'model',
      failure?.status || (['missing', 'auth_required', 'error'].includes(item.status)
        ? 'unavailable' : 'unknown'),
      failure?.detail || item.detail || '', failure?.checkedAt || null);
  }
  for (const item of gitlabRepos) {
    const id = `gitlab:${item.remoteKey}`;
    const failure = providerFailures[id];
    add(id, item.name || item.project, 'repository',
      failure?.status || 'unknown', failure?.detail || '', failure?.checkedAt || null);
  }
  for (const item of analysisSources) add(item.id, item.name, item.kind,
    item.enabled ? 'unknown' : 'disabled',
    item.lastCheck?.error || '', item.lastCheck?.checkedAt || null);
  for (const [id, probe] of Object.entries(probeResults)) {
    if (!rows.some(row => row.id === id)) add(id, probe.name || id,
      probe.kind || 'other', 'unknown', probe.detail || '');
  }
  return rows;
}
