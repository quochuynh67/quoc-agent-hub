import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

async function waitFor(check) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const value = await check().catch(() => null);
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Agent Hub did not become ready');
}

test('private Markdown draft requires selected recipient, verified document, and one send', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-hub-direct-test-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const token = 'direct-test-token-at-least-24-characters';
  const sentFile = path.join(dir, 'sent.jsonl');
  const documentFile = path.join(dir, 'guide.md');
  const cli = path.join(dir, 'fake-lark');
  const claude = path.join(dir, 'claude');
  const config = path.join(dir, 'config.json');
  await fs.writeFile(documentFile, '# Guide\n\nNội dung chính.');
  await fs.writeFile(cli, `#!/usr/bin/env node
const fs=require('fs');const args=process.argv.slice(2);let out;
if(args.includes('auth')&&args.includes('status')) out={appId:'cli_test',identities:{user:{status:'ready',openId:'ou_self',userName:'Huỳnh Quốc',scope:'im:message.send_as_user im:message im:chat:read search:message im:message.reactions:read'}}};
else if(args.includes('+search-user')) {console.error('missing required scope(s): contact:user:search');process.exit(1)}
else if(args.includes('+chat-list')) out={ok:true,data:{chats:[{chat_mode:'p2p',p2p_target_type:'user',p2p_target_id:'ou_other',chat_id:'oc_private',name:'Quốc Huỳnh'},{chat_mode:'p2p',p2p_target_type:'user',p2p_target_id:'ou_self',chat_id:'oc_self',name:'Huỳnh Quốc'}]}};
else if(args.includes('+chat-messages-list')) out={ok:true,data:{messages:[{message_id:'om_1',content:'Mình cần bản tóm tắt ngắn',sender:{id:'ou_other'}}]}};
else if(args.includes('+messages-send')) {fs.appendFileSync(process.env.MOCK_SENT_FILE,JSON.stringify(args)+'\\n');out={ok:true,data:{message_id:'om_sent'}}}
else out={ok:true,data:{messages:[]}};
console.log(JSON.stringify(out));
`, { mode: 0o755 });
  await fs.writeFile(claude, '#!/usr/bin/env node\nif(process.argv[2]==="auth"){console.log(JSON.stringify({loggedIn:true}));process.exit(0);}\nconsole.log("Chào bạn, mình gửi tài liệu ngắn để bạn xem nhé.");\n', { mode: 0o755 });
  await fs.writeFile(config, JSON.stringify({ port, host: '127.0.0.1',
    dataDir: path.join(dir, 'data'), defaultWorkspace: dir, repos: [],
    pollMinutes: 60, modelPolicy: { codingPrimary: 'claude', reviewers: [],
      reviewReplies: false, reviewFixes: false },
    larkPersonal: { enabled: true, command: cli, profile: 'test' } }));
  const server = spawn(process.execPath, [path.join(here, 'server.mjs')], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`,
      MOCK_SENT_FILE: sentFile, AGENT_HUB_CONFIG: config, AGENT_HUB_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const post = async (route, data) => {
      const response = await fetch(`${base}${route}`, {
        method: 'POST', headers, body: JSON.stringify(data) });
      return { status: response.status, body: await response.json() };
    };
    await waitFor(async () => (await fetch(`${base}/api/jobs`)).status === 401);
    const people = await fetch(`${base}/api/direct/people?query=${encodeURIComponent('gởi tài liệu markdown cho Quốc Huỳnh')}`,
      { headers }).then(response => response.json());
    assert.deepEqual(people.people.map(person => person.id), ['ou_other']);
    const preview = await post('/api/direct/preview', { markdownPath: documentFile });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.text, '# Guide\n\nNội dung chính.');
    const draft = await post('/api/direct/draft', { recipientId: 'ou_other',
      instruction: 'gởi tài liệu markdown cho Quốc Huỳnh', markdownPath: documentFile });
    assert.equal(draft.status, 202);
    const jobId = draft.body.job.id;
    const completed = await waitFor(async () => {
      const response = await fetch(`${base}/api/jobs`, { headers }).then(value => value.json());
      return response.jobs.find(job => job.id === jobId && job.status === 'completed');
    });
    assert.match(completed.draft, /Chào bạn/);
    const invalid = await post('/api/direct/send', { recipientId: 'ou_self',
      draftJobId: jobId, expectedHash: preview.body.hash, intro: completed.draft,
      markdownPath: documentFile });
    assert.equal(invalid.status, 400);
    const send = await post('/api/direct/send', { recipientId: 'ou_other',
      draftJobId: jobId, expectedHash: preview.body.hash, intro: completed.draft,
      markdownPath: documentFile });
    assert.equal(send.status, 200);
    const args = JSON.parse((await fs.readFile(sentFile, 'utf8')).trim());
    assert.equal(args[args.indexOf('--user-id') + 1], 'ou_other');
    assert.match(args[args.indexOf('--markdown') + 1], /# Guide\n\nNội dung chính\./);
    const duplicate = await post('/api/direct/send', { recipientId: 'ou_other',
      draftJobId: jobId, expectedHash: preview.body.hash, intro: completed.draft,
      markdownPath: documentFile });
    assert.equal(duplicate.status, 400);
    assert.equal((await fs.readFile(sentFile, 'utf8')).trim().split('\n').length, 1);
  } finally {
    server.kill('SIGTERM');
    await fs.rm(dir, { recursive: true, force: true });
  }
});
