import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { normalizeGitlabRepo, parseGitRemote,
  prepareCodeRepositories } from './gitlab_repos.mjs';

const exec = promisify(execFile);

test('accepts credential-free GitLab URLs and rejects embedded secrets', () => {
  const repo = normalizeGitlabRepo({ name: 'frontend',
    remote: 'git@git.stacktech.org:team/frontend.git' });
  assert.equal(repo.remoteKey, 'git.stacktech.org/team/frontend');
  assert.equal(parseGitRemote('https://git.stacktech.org/team/frontend.git')?.key,
    repo.remoteKey);
  assert.throws(() => normalizeGitlabRepo({ name: 'x',
    remote: 'https://secret@git.stacktech.org/team/frontend.git' }), /không chứa token/);
  assert.equal(parseGitRemote('file:///private/repo.git'), null);
});

test('uses local repo first and clones only a missing approved remote', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-hub-repo-test-'));
  try {
    const source = path.join(root, 'source');
    const bare = path.join(root, 'bare.git');
    await fs.mkdir(source);
    await exec('git', ['-C', source, 'init', '-q']);
    await exec('git', ['-C', source, 'config', 'user.email', 'test@example.com']);
    await exec('git', ['-C', source, 'config', 'user.name', 'Test']);
    await fs.writeFile(path.join(source, 'README.md'), 'repo source');
    await exec('git', ['-C', source, 'add', 'README.md']);
    await exec('git', ['-C', source, 'commit', '-qm', 'initial']);
    await exec('git', ['clone', '--bare', '-q', source, bare]);
    const run = async (command, args, options) => (await exec(command, args, {
      timeout: options.timeout, env: options.env,
    })).stdout;
    const remote = { name: 'remote', remote: bare, remoteKey: 'test/remote' };
    const prepared = await prepareCodeRepositories([], [remote], run, { baseDir: root });
    try {
      assert.equal((await fs.readFile(path.join(prepared.repos[0].path, 'README.md'), 'utf8')),
        'repo source');
      assert.equal(prepared.repos[0].fetched, true);
    } finally { await prepared.cleanup(); }
    const local = { name: 'local', path: source, remoteKey: 'test/remote' };
    const preferred = await prepareCodeRepositories([local], [remote], run,
      { baseDir: root, refreshLocal: false });
    assert.deepEqual(preferred.repos, [local]);
    await preferred.cleanup();
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('keeps available code when one GitLab remote rejects cloning', async () => {
  const local = { name: 'frontend', path: '/tmp/frontend', remoteKey: 'test/frontend' };
  const remote = { name: 'private-backend', remote: 'https://example.test/backend.git',
    remoteKey: 'test/backend' };
  const prepared = await prepareCodeRepositories([local], [remote], async () => {
    throw new Error('HTTP 403');
  }, { refreshLocal: false });
  assert.deepEqual(prepared.repos, [local]);
  assert.match(prepared.unavailable[0].reason, /HTTP 403/);
  await prepared.cleanup();
});

test('pulls a clean tracked local branch and leaves dirty work untouched', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-hub-pull-test-'));
  try {
    const origin = path.join(root, 'origin.git');
    const writer = path.join(root, 'writer');
    const reader = path.join(root, 'reader');
    await exec('git', ['init', '--bare', '-q', origin]);
    await exec('git', ['clone', '-q', origin, writer]);
    await exec('git', ['-C', writer, 'config', 'user.email', 'test@example.com']);
    await exec('git', ['-C', writer, 'config', 'user.name', 'Test']);
    await fs.writeFile(path.join(writer, 'README.md'), 'one');
    await exec('git', ['-C', writer, 'add', '.']);
    await exec('git', ['-C', writer, 'commit', '-qm', 'one']);
    await exec('git', ['-C', writer, 'push', '-q', '-u', 'origin', 'HEAD']);
    await exec('git', ['clone', '-q', origin, reader]);
    await fs.writeFile(path.join(writer, 'README.md'), 'two');
    await exec('git', ['-C', writer, 'commit', '-qam', 'two']);
    await exec('git', ['-C', writer, 'push', '-q']);
    const run = async (command, args, options) => (await exec(command, args,
      { timeout: options.timeout, env: options.env })).stdout;
    const repo = { name: 'reader', path: reader, remoteKey: 'test/reader' };
    const first = await prepareCodeRepositories([repo], [], run);
    assert.equal(first.repos[0].refresh.status, 'updated');
    assert.equal(await fs.readFile(path.join(reader, 'README.md'), 'utf8'), 'two');
    await fs.writeFile(path.join(reader, 'README.md'), 'local work');
    // Nothing new on the remote: local edits are left alone and the repo is simply up to date.
    const second = await prepareCodeRepositories([repo], [], run);
    assert.equal(second.repos[0].refresh.status, 'up_to_date');
    assert.equal(await fs.readFile(path.join(reader, 'README.md'), 'utf8'), 'local work');
    // New remote commit plus a tracked local edit: the pull is refused and the edit survives.
    await fs.writeFile(path.join(writer, 'README.md'), 'three');
    await exec('git', ['-C', writer, 'commit', '-qam', 'three']);
    await exec('git', ['-C', writer, 'push', '-q']);
    const third = await prepareCodeRepositories([repo], [], run);
    assert.equal(third.repos[0].refresh.status, 'skipped');
    assert.match(third.repos[0].refresh.reason, /commit mới/);
    assert.equal(await fs.readFile(path.join(reader, 'README.md'), 'utf8'), 'local work');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
