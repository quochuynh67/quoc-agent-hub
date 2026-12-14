import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);

const here = path.dirname(fileURLToPath(import.meta.url));

test('API requires token, blocks other origins, and validates send targets', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-hub-test-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const configPath = path.join(dir, 'config.json');
  const root = path.join(dir, 'repos');
  await fs.mkdir(path.join(root, 'frontend'), { recursive: true });
  await fs.mkdir(path.join(root, 'backend'), { recursive: true });
  await exec('git', ['-C', path.join(root, 'frontend'), 'init', '-q']);
  await exec('git', ['-C', path.join(root, 'backend'), 'init', '-q']);
  await fs.writeFile(configPath, JSON.stringify({
    port, host: '127.0.0.1', dataDir: path.join(dir, 'data'),
    allowedOrigins: ['https://portfolio.example'], localPreview: true, repos: [],
  }));
  const token = 'test-token-with-at-least-24-chars';
  const server = spawn(process.execPath, [path.join(here, 'server.mjs')], {
    env: { ...process.env, AGENT_HUB_CONFIG: configPath, AGENT_HUB_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverError = '';
  server.stderr.on('data', chunk => { serverError += chunk; });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        const result = await fetch(`http://127.0.0.1:${port}/api/jobs`);
        if (result.status === 401) { ready = true; break; }
      } catch { /* still starting */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(ready, true, `server starts: ${serverError}`);
    const base = `http://127.0.0.1:${port}`;
    const headers = { Authorization: `Bearer ${token}` };
    assert.equal((await fetch(`${base}/api/jobs`)).status, 401);
    assert.equal((await fetch(`${base}/api/jobs`, { headers: { ...headers, Origin: 'https://evil.example' } })).status, 403);
    assert.equal((await fetch(`${base}/api/local-pair`)).status, 401);
    const pair = await fetch(`${base}/api/local-pair`, { headers: { Origin: 'https://portfolio.example' } });
    assert.equal(pair.status, 401);
    const privateNetwork = await fetch(`${base}/api/local-pair`, {
      method: 'OPTIONS', headers: { Origin: 'https://portfolio.example',
        'Access-Control-Request-Private-Network': 'true' },
    });
    assert.equal(privateNetwork.status, 204);
    assert.equal(privateNetwork.headers.get('access-control-allow-private-network'), 'true');
    const snapshot = await fetch(`${base}/api/snapshot`, { headers });
    assert.equal(snapshot.status, 200);
    assert.deepEqual((await snapshot.json()).issues, []);
    const pause = await fetch(`${base}/api/scan/pause`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused: true }),
    });
    assert.equal(pause.status, 200);
    assert.equal((await pause.json()).paused, true);
    assert.equal((await (await fetch(`${base}/api/scan`, { headers })).json()).nextScanAt, null);
    const resume = await fetch(`${base}/api/scan/pause`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused: false }),
    });
    assert.equal(resume.status, 200);
    assert.equal((await resume.json()).paused, false);
    const scan = await fetch(`${base}/api/workspace/scan`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ root }),
    });
    assert.equal(scan.status, 200);
    const found = await scan.json();
    assert.deepEqual(found.repos.map(repo => repo.name), ['backend', 'frontend']);
    const selectedPath = found.repos[0].path;
    const save = await fetch(`${base}/api/workspace`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ root, selectedPaths: [selectedPath] }),
    });
    assert.equal(save.status, 200);
    assert.deepEqual((await save.json()).repos.map(repo => repo.path), [selectedPath]);
    const remote = 'git@git.example.com:team/backend.git';
    const addRemote = await fetch(`${base}/api/gitlab-repos`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', repo: { name: 'backend-remote', remote } }),
    });
    assert.equal(addRemote.status, 200);
    assert.equal((await addRemote.json()).gitlabRepos[0].remote, remote);
    const removeRemote = await fetch(`${base}/api/gitlab-repos`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'remove',
        remoteKey: 'git.example.com/team/backend' }),
    });
    assert.deepEqual((await removeRemote.json()).gitlabRepos, []);
    assert.deepEqual(await fs.readFile(path.join(dir, 'data/gitlab_repos.json'), 'utf8')
      .then(JSON.parse), []);
    const automation = await fetch(`${base}/api/automation`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoAnalyze: false, autoReply: false }),
    });
    assert.equal(automation.status, 200);
    assert.deepEqual(await automation.json(), { autoAnalyze: false, autoReply: false,
      replyAs: 'user', analysisLanguage: 'vi', enabledAt: null });
    const english = await fetch(`${base}/api/automation`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoAnalyze: false, autoReply: false,
        analysisLanguage: 'en' }),
    });
    assert.equal(english.status, 200);
    assert.equal((await english.json()).analysisLanguage, 'en');
    const modelPolicy = await fetch(`${base}/api/model-policy`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ codingPrimary: 'codex', reviewers: ['claude', 'grok'],
        maxRounds: 3, reviewReplies: true, reviewFixes: true }),
    });
    assert.equal(modelPolicy.status, 200);
    assert.equal((await modelPolicy.json()).modelPolicy.codingPrimary, 'codex');
    assert.deepEqual((await fs.readFile(path.join(dir, 'data/model_policy.json'), 'utf8')
      .then(JSON.parse)).reviewers, ['claude', 'grok']);
    const invalidPolicy = await fetch(`${base}/api/model-policy`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewers: ['unknown-cli'] }),
    });
    assert.equal(invalidPolicy.status, 400);
    assert.equal((await fetch(`${base}/api/scan`, { headers }).then(r => r.json())).status, 'disabled');
    const invalid = await fetch(`${base}/api/workspace`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ root, selectedPaths: [dir] }),
    });
    assert.equal(invalid.status, 400);
    const send = await fetch(`${base}/api/send`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'slack', targetId: 'unknown', text: 'hello' }),
    });
    assert.equal(send.status, 400);
    assert.match((await send.json()).error, /Target is not configured/);
  } finally {
    server.kill('SIGTERM');
    await fs.rm(dir, { recursive: true, force: true });
  }
});
