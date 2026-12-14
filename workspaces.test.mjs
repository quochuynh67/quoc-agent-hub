import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { discoverRepositories, githubFromRemote, selectRepositories } from './workspaces.mjs';

const exec = promisify(execFile);

test('discovers frontend and backend Git repos without following symlinks', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-hub-repos-'));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-hub-outside-'));
  try {
    for (const name of ['frontend', 'backend']) {
      const dir = path.join(root, name);
      await fs.mkdir(dir);
      await exec('git', ['-C', dir, 'init', '-q']);
    }
    await exec('git', ['-C', path.join(root, 'frontend'), 'remote', 'add',
      'origin', 'https://user@github.com/example/ui.git']);
    await fs.symlink(outside, path.join(root, 'outside-link'));
    const found = await discoverRepositories(root);
    assert.deepEqual(found.repos.map(repo => repo.name), ['backend', 'frontend']);
    assert.equal(found.repos[1].github, 'example/ui');
    assert.deepEqual(selectRepositories(found, [found.repos[0].path]).map(repo => repo.name), ['backend']);
    assert.throws(() => selectRepositories(found, [outside]), /không thuộc/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  }
});

test('parses GitHub remotes without exposing embedded credentials', () => {
  assert.equal(githubFromRemote('git@github.com:owner/api.git'), 'owner/api');
  assert.equal(githubFromRemote('https://secret@github.com/owner/api.git'), 'owner/api');
  assert.equal(githubFromRemote('https://gitlab.com/owner/api.git'), null);
});
