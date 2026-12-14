export function gitlabProjectApi(repo, allowedHost) {
  const host = String(allowedHost || '').toLowerCase();
  if (!host || !/^[a-z0-9.-]+(?::\d+)?$/.test(host) ||
      String(repo?.host || repo?.remoteHost || '').toLowerCase() !== host ||
      !repo.project && !repo.remoteKey) return null;
  const project = repo.project || repo.remoteKey.slice(host.length + 1);
  if (!project || project.split('/').some(part => !part || part === '.' || part === '..')) return null;
  return `https://${host}/api/v4/projects/${encodeURIComponent(project)}`;
}

export function normalizeGitlabIssue(raw, repo) {
  const number = Number(raw?.iid);
  if (!Number.isInteger(number) || number < 1 || !raw?.web_url || !raw?.title) return null;
  const labels = Array.isArray(raw.labels) ? raw.labels.map(name =>
    ({ name: String(name) })) : [];
  if (!labels.some(label => /bug|defect|fix|lỗi/i.test(label.name))) return null;
  return { source: 'gitlab', repo: repo.name, number,
    canSolve: !!repo.path,
    title: String(raw.title), body: String(raw.description || ''),
    url: String(raw.web_url), labels,
    assignees: Array.isArray(raw.assignees) ? raw.assignees.map(user =>
      ({ login: user.username, name: user.name })) : [],
    updatedAt: String(raw.updated_at || raw.created_at || '') };
}

export async function fetchGitlabIssues(repos, { host, token, fetchImpl = fetch }) {
  if (!host || !token) return { items: [], errors: [], configured: false };
  const items = [];
  const errors = [];
  for (const repo of repos) {
    const api = gitlabProjectApi(repo, host);
    if (!api) continue;
    try {
      const url = new URL(`${api}/issues`);
      url.searchParams.set('state', 'opened');
      url.searchParams.set('per_page', '100');
      url.searchParams.set('order_by', 'updated_at');
      url.searchParams.set('sort', 'desc');
      const response = await fetchImpl(url, { headers: { 'PRIVATE-TOKEN': token },
        signal: AbortSignal.timeout(12_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const records = await response.json();
      if (!Array.isArray(records)) throw new Error('Invalid issue list');
      items.push(...records.map(item => normalizeGitlabIssue(item, repo)).filter(Boolean));
    } catch (error) {
      errors.push(`GitLab ${repo.name}: ${String(error.message || error).slice(0, 150)}`);
    }
  }
  return { items, errors, configured: true };
}

export async function fetchGitlabIssue(repo, number,
    { host, token, fetchImpl = fetch }) {
  const api = gitlabProjectApi(repo, host);
  if (!api || !token || !Number.isInteger(number) || number < 1) {
    throw new Error('GitLab issue source is not configured');
  }
  const response = await fetchImpl(`${api}/issues/${number}`,
    { headers: { 'PRIVATE-TOKEN': token }, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`GitLab issue HTTP ${response.status}`);
  const issue = normalizeGitlabIssue(await response.json(), repo);
  if (!issue || issue.number !== number) throw new Error('GitLab issue is not labeled as a bug');
  return issue;
}
