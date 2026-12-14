// Every knowledge source the assistant can read, in one list for the map and summaries.
export function sourceState(source) {
  if (source.enabled !== true) return 'off';
  return source.lastCheck?.status === 'error' ? 'error' : 'on';
}

export function knowledgeNodes(snapshot) {
  if (!snapshot) return [];
  const workspace = snapshot.workspace || {};
  const connections = snapshot.connections || [];
  const connected = (id) => connections.some((item) => item.id === id && item.connected === true);
  const local = (workspace.repos || []).filter((repo) => repo && typeof repo === 'object');
  const localNames = new Set(local.map((repo) => String(repo.name)));
  const gitlabOnly = (workspace.gitlabRepos || [])
    .filter((repo) => repo && !localNames.has(String(repo.name)));
  const nodes = [
    { id: 'builtin:lark', kind: 'chat', name: 'Lark chat', subtitle: 'Chat cá nhân và nhóm',
      state: connected('lark_personal') ? 'on' : 'off',
      detail: connected('lark_personal') ? 'Đọc tin bằng profile CLI' : 'Chưa kết nối profile CLI' },
    { id: 'builtin:slack', kind: 'chat', name: 'Slack', subtitle: 'Kênh đã cấu hình',
      state: connected('slack') ? 'on' : 'off',
      detail: connected('slack') ? 'Đang đọc nguồn Slack' : 'Chưa có bot token' },
  ];
  if (workspace.githubAuthenticated === true) {
    nodes.push({ id: 'builtin:github', kind: 'issues', name: 'GitHub issues', subtitle: 'Issue các repo GitHub', state: 'on', detail: 'Đã xác thực GitHub' });
  }
  if (workspace.gitlabIssuesConfigured === true) {
    nodes.push({ id: 'builtin:gitlab', kind: 'issues', name: 'GitLab issues', subtitle: 'Issue các repo GitLab', state: 'on', detail: 'Đã cấu hình GitLab' });
  }
  for (const repo of local) {
    nodes.push({ id: `repo:${repo.path}`, kind: 'code', name: String(repo.name), subtitle: `Source code · ${repo.branch || 'local'}`, state: 'on', detail: String(repo.path || '') });
  }
  for (const repo of gitlabOnly) {
    nodes.push({ id: `gitlab:${repo.remoteKey}`, kind: 'code', name: String(repo.name), subtitle: 'Repo GitLab dự phòng', state: 'on', detail: String(repo.remoteKey || '') });
  }
  for (const source of snapshot.analysisSources || []) {
    const state = sourceState(source);
    nodes.push({
      id: `cli:${source.id}`, kind: 'cli', sourceId: source.id, name: source.name, subtitle: 'Nguồn CLI', state,
      detail: state === 'error' ? `Lỗi: ${source.lastCheck?.error || ''}` : state === 'on' ? 'Đang đọc khi phân tích' : 'Đang tắt',
    });
  }
  return nodes;
}
