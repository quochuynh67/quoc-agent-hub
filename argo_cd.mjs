import { spawnSync } from 'node:child_process';

function safeRepositoryUrl(value) {
  const raw = String(value || '');
  try {
    const url = new URL(raw);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch { return raw.replace(/:\/\/[^/@]+@/, '://[redacted]@').slice(0, 300); }
}

export function summarizeArgoApplications(payload, query = '') {
  const items = Array.isArray(payload?.items) ? payload.items : [];
  const terms = String(query).toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) || [];
  const applications = items.map(item => ({
    name: item.metadata?.name || '',
    project: item.spec?.project || '',
    namespace: item.spec?.destination?.namespace || '',
    repository: safeRepositoryUrl(item.spec?.source?.repoURL || item.spec?.sources?.[0]?.repoURL),
    path: item.spec?.source?.path || item.spec?.sources?.[0]?.path || '',
    sync: item.status?.sync?.status || 'Unknown',
    health: item.status?.health?.status || 'Unknown',
    syncRevision: item.status?.sync?.revision || '',
    observedAt: item.status?.reconciledAt || '',
    images: (item.status?.summary?.images || []).slice(0, 5),
  })).filter(item => item.name);
  const score = item => terms.filter(term =>
    `${item.name} ${item.project} ${item.namespace} ${item.repository} ${item.path}`
      .toLowerCase().includes(term)).length;
  applications.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  return { total: applications.length, matched: applications.filter(item => score(item) > 0).length,
    applications: applications.slice(0, 50),
    note: 'Argo CD reports sync/health and desired sync revision; verify running image separately when needed.' };
}

function tokenFromKeychain() {
  const result = spawnSync('security', ['find-generic-password', '-s', 'agent-hub-argocd', '-w'],
    { encoding: 'utf8', timeout: 5000 });
  return result.status === 0 ? result.stdout.trim() : '';
}

export async function readArgoApplications(baseUrl, query, { token, fetcher = fetch } = {}) {
  const url = new URL('/api/v1/applications', baseUrl);
  if (url.protocol !== 'https:') throw new Error('Argo CD cần URL HTTPS');
  const credential = token || process.env.AGENT_HUB_ARGOCD_TOKEN || tokenFromKeychain();
  if (!credential) throw new Error('Chưa có token Argo CD chỉ đọc trong Keychain agent-hub-argocd');
  const response = await fetcher(url, {
    headers: { Authorization: `Bearer ${credential}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Argo CD trả HTTP ${response.status}`);
  return summarizeArgoApplications(await response.json(), query);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const [query = '', baseUrl = 'https://argocd.stacktech.org'] = process.argv.slice(2);
  try {
    process.stdout.write(`${JSON.stringify(await readArgoApplications(baseUrl, query))}\n`);
  } catch (error) {
    process.stderr.write(`${String(error.message || error)}\n`);
    process.exitCode = 1;
  }
}
