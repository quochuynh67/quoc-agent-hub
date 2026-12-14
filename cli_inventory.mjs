const defaults = [
  { id: 'claude', name: 'Claude Code', command: 'claude', integrated: true,
    installHint: 'curl -fsSL https://claude.ai/install.sh | bash',
    authHint: 'claude auth login',
    installUrl: 'https://code.claude.com/docs/en/overview' },
  { id: 'codex', name: 'Codex CLI', command: 'codex', integrated: true,
    installHint: 'npm install -g @openai/codex@latest',
    authHint: 'codex login',
    installUrl: 'https://developers.openai.com/codex/cli' },
  { id: 'antigravity', name: 'Antigravity CLI', command: 'agy', integrated: false,
    installHint: 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
    authHint: 'agy',
    installUrl: 'https://antigravity.google/docs/cli-getting-started' },
  { id: 'grok', name: 'Grok Build', command: 'grok', integrated: false,
    installHint: 'curl -fsSL https://x.ai/cli/install.sh | bash',
    authHint: 'grok login',
    installUrl: 'https://x.ai/build' },
  { id: 'kiro', name: 'Kiro CLI', command: 'kiro-cli', integrated: false,
    installHint: 'curl -fsSL https://cli.kiro.dev/install | bash',
    authHint: 'kiro-cli login',
    installUrl: 'https://kiro.dev/docs/getting-started/installation/' },
];

export function cliCatalog(extra = []) {
  const byId = new Map(defaults.map(item => [item.id, item]));
  for (const raw of extra) {
    if (!raw || !/^[a-z0-9_-]{1,50}$/i.test(raw.id || '') ||
        byId.has(raw.id) || typeof raw.command !== 'string' || !raw.command.trim()) continue;
    byId.set(raw.id, {
      id: raw.id, name: String(raw.name || raw.id).slice(0, 80),
      command: raw.command, integrated: false,
      versionArgs: Array.isArray(raw.versionArgs) ? raw.versionArgs : ['--version'],
      reviewArgs: Array.isArray(raw.reviewArgs) && raw.reviewArgs.every(arg =>
        typeof arg === 'string' && arg.length < 2000) ? raw.reviewArgs : null,
      installHint: String(raw.installHint || '').slice(0, 300),
      installUrl: String(raw.installUrl || ''),
    });
  }
  return [...byId.values()];
}

export async function inspectClis(run, extra = []) {
  return Promise.all(cliCatalog(extra).map(async item => {
    const publicItem = { id: item.id, name: item.name, command: item.command,
      integrated: item.integrated, installHint: item.installHint,
      installUrl: item.installUrl, authHint: item.authHint || '' };
    let version;
    try {
      version = String(await run(item.command, item.versionArgs || ['--version'],
        { timeout: 5_000, maxOutput: 500 })).split('\n')[0].slice(0, 120);
    } catch (error) {
      const message = String(error.message || error);
      return { ...publicItem, status: /ENOENT|command not found/i.test(message)
        ? 'missing' : 'error', detail: message.slice(0, 160) };
    }
    if (item.id === 'claude') {
      try {
        const output = await run('claude', ['auth', 'status', '--json'],
          { timeout: 5_000, maxOutput: 1000 });
        const auth = JSON.parse(output);
        return { ...publicItem, version, status: auth.loggedIn === true
          ? 'ready' : 'auth_required' };
      } catch { return { ...publicItem, version, status: 'auth_required' }; }
    }
    if (item.id === 'codex') {
      try {
        const output = await run('codex', ['login', 'status'],
          { timeout: 5_000, maxOutput: 500, includeStderr: true });
        return { ...publicItem, version,
          status: /logged in|authenticated/i.test(output) ? 'ready' : 'auth_required' };
      } catch { return { ...publicItem, version, status: 'auth_required' }; }
    }
    return { ...publicItem, version, status: 'installed' };
  }));
}
