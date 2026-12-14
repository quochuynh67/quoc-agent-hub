import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseGitRemote } from './gitlab_repos.mjs';

const exec = promisify(execFile);
const skipped = new Set(['.git', '.dart_tool', '.next', '.nuxt', '.venv',
  'build', 'dist', 'node_modules', 'vendor', 'Pods', 'DerivedData']);

export function githubFromRemote(remote) {
  if (!remote) return null;
  let pathname;
  if (/^(?:ssh:\/\/)?git@github\.com[:/]/i.test(remote)) {
    pathname = remote.replace(/^(?:ssh:\/\/)?git@github\.com[:/]/i, '');
  } else {
    try {
      const url = new URL(remote);
      if (url.hostname.toLowerCase() !== 'github.com') return null;
      pathname = url.pathname.replace(/^\//, '');
    } catch { return null; }
  }
  const slug = pathname.replace(/\.git$/i, '').replace(/\/$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(slug) ? slug : null;
}

async function git(cwd, args) {
  const { stdout } = await exec('git', ['-C', cwd, ...args], {
    timeout: 5000, maxBuffer: 20_000,
  });
  return stdout.trim();
}

export async function discoverRepositories(rootInput, { maxDepth = 3, maxDirectories = 500 } = {}) {
  if (typeof rootInput !== 'string' || !path.isAbsolute(rootInput)) {
    throw new Error('Nhập đường dẫn thư mục tuyệt đối trên máy host');
  }
  const root = await fs.realpath(rootInput);
  if (!(await fs.stat(root)).isDirectory() || root === path.parse(root).root) {
    throw new Error('Chọn một thư mục chứa repo, không chọn gốc ổ đĩa');
  }
  const queue = [{ dir: root, depth: 0 }];
  const repos = [];
  let visited = 0;
  while (queue.length && visited < maxDirectories) {
    const { dir, depth } = queue.shift();
    visited++;
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); }
    catch { continue; }
    if (entries.some(entry => entry.name === '.git' &&
        (entry.isDirectory() || entry.isFile()))) {
      try {
        const top = await fs.realpath(await git(dir, ['rev-parse', '--show-toplevel']));
        if (top === dir) {
          const remote = await git(dir, ['remote', 'get-url', 'origin']).catch(() => '');
          const parsed = parseGitRemote(remote);
          const github = githubFromRemote(remote);
          const branch = await git(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
            .catch(() => '(detached HEAD)');
          repos.push({ name: path.relative(root, dir) || path.basename(dir),
            path: dir, github, branch,
            remoteKey: !github ? parsed?.key || null : null,
            gitlabRemote: !github ? parsed?.remote || null : null,
            remoteHost: github ? 'github.com' : parsed?.host || (remote ? 'other' : null) });
        }
      } catch { /* Invalid or unreadable Git directory. */ }
    }
    if (depth >= maxDepth) continue;
    for (const entry of entries) {
      if (entry.isDirectory() && !skipped.has(entry.name) &&
          !entry.name.startsWith('.')) {
        queue.push({ dir: path.join(dir, entry.name), depth: depth + 1 });
      }
    }
  }
  return { root, repos: repos.sort((a, b) => a.name.localeCompare(b.name)),
    truncated: queue.length > 0 };
}

export function selectRepositories(discovered, selectedPaths) {
  if (!Array.isArray(selectedPaths) || selectedPaths.length > 50 ||
      selectedPaths.some(value => typeof value !== 'string')) {
    throw new Error('Danh sách repo không hợp lệ');
  }
  const allowed = new Map(discovered.repos.map(repo => [repo.path, repo]));
  const selected = [];
  for (const repoPath of new Set(selectedPaths)) {
    const repo = allowed.get(repoPath);
    if (!repo) throw new Error('Repo không thuộc thư mục đã quét');
    selected.push(repo);
  }
  return selected;
}
