import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

async function waitFor(check, timeout = 12_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const result = await check().catch(() => null);
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for Agent Hub');
}

test('new Lark bug is replied once with mentions and existing owner replies are not duplicated', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-hub-auto-test-'));
  const messageFile = path.join(dir, 'message.json');
  const replyFile = path.join(dir, 'replies.jsonl');
  const existingReplyFile = path.join(dir, 'existing-reply.txt');
  const humanReplyFile = path.join(dir, 'human-replies.json');
  const decisionFile = path.join(dir, 'decision.json');
  const promptFile = path.join(dir, 'prompts.txt');
  const reviewFile = path.join(dir, 'reviews.txt');
  const reviewDecisionFile = path.join(dir, 'review-decision.json');
  const cliPath = path.join(dir, 'fake-lark');
  const claudePath = path.join(dir, 'claude');
  const codexPath = path.join(dir, 'codex');
  const sourcePath = path.join(dir, 'query-logs');
  const port = 21000 + Math.floor(Math.random() * 20000);
  const token = 'automation-test-token-at-least-24-characters';
  await fs.writeFile(cliPath, `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
const message = fs.existsSync(process.env.MOCK_MESSAGE_FILE) ? JSON.parse(fs.readFileSync(process.env.MOCK_MESSAGE_FILE)) : null;
let value;
if (args.includes('auth') && args.includes('status')) value = {identities:{user:{status:'ready',available:true,userName:'Test',openId:'ou_self',scope:'search:message im:message.reactions:read im:message.send_as_user im:message'}}};
else if (args.includes('+messages-search')) value = {ok:true,data:{messages:message?[message]:[]}};
else if (args.includes('+threads-messages-list')) { const already=fs.existsSync(process.env.MOCK_EXISTING_REPLY_FILE) && fs.readFileSync(process.env.MOCK_EXISTING_REPLY_FILE,'utf8').trim()===message?.message_id; const human=fs.existsSync(process.env.MOCK_HUMAN_REPLY_FILE)?JSON.parse(fs.readFileSync(process.env.MOCK_HUMAN_REPLY_FILE)):null; value={ok:true,data:{messages:message?[message,...(already?[{message_id:'om_manual',chat_id:message.chat_id,content:'Đã trả lời thủ công',create_time:String(Date.now()),sender:{id:'ou_self',name:'Test',sender_type:'user'}}]:[]),...(human?.messageId===message.message_id?human.replies:[])]:[]}}; }
else if (args.includes('+messages-reply')) { fs.appendFileSync(process.env.MOCK_REPLY_FILE, JSON.stringify(args)+'\\n'); value={ok:true,data:{message_id:'om_sent'}}; }
else value={ok:true,data:{messages:[]}};
console.log(JSON.stringify(value));
`, { mode: 0o755 });
  await fs.writeFile(claudePath, `#!/usr/bin/env node
const fs=require('fs');
const args=process.argv.join(' ');
if(process.argv[2]==='auth'){console.log(JSON.stringify({loggedIn:true}));process.exit(0);}
fs.appendFileSync(process.env.MOCK_PROMPT_FILE,args+'\\n');
console.log(args.includes('Decide whether to add a reply') ? fs.readFileSync(process.env.MOCK_DECISION_FILE,'utf8') : args.includes('Based on the verified analysis') ? 'Đã kiểm tra và cần thêm log Network.' : 'Đã xác nhận lỗi đang cần điều tra.');
`, { mode: 0o755 });
  await fs.writeFile(codexPath, `#!/usr/bin/env node
const fs=require('fs');
const args=process.argv.slice(2);
if(args.includes('--version')) console.log('codex 1.0');
else if(args[0]==='login') console.log('Logged in using ChatGPT');
else {fs.appendFileSync(process.env.MOCK_REVIEW_FILE,args.join(' ')+'\\n');const answer=fs.readFileSync(process.env.MOCK_REVIEW_DECISION_FILE,'utf8');const at=args.indexOf('--output-last-message');if(at>=0) fs.writeFileSync(args[at+1],answer);console.log('Codex progress log');}
`, { mode: 0o755 });
  await fs.writeFile(sourcePath, '#!/usr/bin/env node\nconsole.log("SENTRY_TRACE_123 "+process.argv.slice(2).join(" "));\n', { mode: 0o755 });
  await fs.writeFile(decisionFile, JSON.stringify({ send: false, reason: 'Đã được trả lời', reply: '' }));
  await fs.writeFile(reviewDecisionFile, JSON.stringify({ verdict: 'approve', reason: 'Verified against thread' }));
  const configPath = path.join(dir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify({ port, host: '127.0.0.1',
    localPreview: true, dataDir: path.join(dir, 'data'), repoRoot: dir,
    defaultWorkspace: dir, repos: [], allowedOrigins: ['https://test.example'],
    pollMinutes: 60, autoAnalyze: true, autoReply: true,
    modelPolicy: { codingPrimary: 'claude', reviewers: ['codex'], reviewCount: 1,
      maxRounds: 2, reviewReplies: true, reviewFixes: true },
    analysisSources: [{ id: 'mock_logs', name: 'Mock logs', kind: 'logs',
      command: sourcePath, args: ['{query}'], enabled: true }],
    larkPersonal: { enabled: true, command: cliPath, profile: 'test', bugKeywords: ['bug'] },
  }));
  const server = spawn(process.execPath, [path.join(here, 'server.mjs')], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`,
      AGENT_HUB_CONFIG: configPath, AGENT_HUB_TOKEN: token,
      MOCK_MESSAGE_FILE: messageFile, MOCK_REPLY_FILE: replyFile,
      MOCK_EXISTING_REPLY_FILE: existingReplyFile,
      MOCK_HUMAN_REPLY_FILE: humanReplyFile,
      MOCK_DECISION_FILE: decisionFile, MOCK_PROMPT_FILE: promptFile,
      MOCK_REVIEW_FILE: reviewFile,
      MOCK_REVIEW_DECISION_FILE: reviewDecisionFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  server.stderr.on('data', chunk => { stderr += chunk; });
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const get = async route => (await fetch(`${base}${route}`, { headers })).json();
  const post = async route => (await fetch(`${base}${route}`, {
    method: 'POST', headers, body: '{}',
  })).json();
  try {
    await waitFor(async () => (await fetch(`${base}/api/jobs`)).status === 401);
    const probe = await fetch(`${base}/api/model-policy/probe`, { method: 'POST',
      headers, body: JSON.stringify({ id: 'codex' }) }).then(response => response.json());
    assert.equal(probe.probe?.status, 'ready');
    await post('/api/scan');
    await waitFor(async () => {
      const state = await get('/api/scan');
      return state.baselineReady && state.status === 'idle';
    });
    await fs.writeFile(messageFile, JSON.stringify({
      message_id: 'om_new_bug', thread_id: 'omt_new_bug', chat_id: 'oc_team', chat_name: 'Team',
      content: 'bug: trang ảnh lỗi', create_time: String(Date.now()),
      sender: { id: 'ou_reporter', name: 'Minh', sender_type: 'user' },
      mentions: [{ id: 'ou_self', name: 'Me' }, { id: 'ou_cc', name: 'QA' }],
    }));
    await post('/api/scan');
    const job = await waitFor(async () => {
      const result = await get('/api/jobs');
      const current = result.jobs?.find(item => item.messageId === 'om_new_bug');
      return current?.status === 'completed' ? current : null;
    });
    assert.equal(job.provider, 'claude');
    assert.equal(job.reply?.status, 'sent', stderr);
    assert.equal(job.review?.approved, true);
    assert.match(await fs.readFile(reviewFile, 'utf8'), /Independently verify/);
    assert.deepEqual(job.evidenceSources?.map(item => item.status), ['ok']);
    assert.match(await fs.readFile(promptFile, 'utf8'), /SENTRY_TRACE_123/);
    const sent = (await fs.readFile(replyFile, 'utf8')).trim().split('\n').map(JSON.parse);
    assert.equal(sent.length, 1);
    const text = sent[0][sent[0].indexOf('--text') + 1];
    assert.match(text, /<at user_id="ou_reporter">Minh<\/at>/);
    assert.match(text, /CC: <at user_id="ou_cc">QA<\/at>/);
    assert.doesNotMatch(text, /Agent:|Model:|không kiểm chứng|tự review/);
    await post('/api/scan');
    await waitFor(async () => (await get('/api/scan')).status === 'idle');
    assert.equal((await fs.readFile(replyFile, 'utf8')).trim().split('\n').length, 1);
    await fs.writeFile(messageFile, JSON.stringify({
      message_id: 'om_manually_replied', thread_id: 'omt_manually_replied', chat_id: 'oc_team', chat_name: 'Team',
      content: 'bug: lỗi tiếp theo', create_time: String(Date.now()),
      sender: { id: 'ou_reporter', name: 'Minh', sender_type: 'user' },
      mentions: [{ id: 'ou_self', name: 'Me' }],
    }));
    await fs.writeFile(existingReplyFile, 'om_manually_replied');
    await post('/api/scan');
    const manualJob = await waitFor(async () => {
      const result = await get('/api/jobs');
      const current = result.jobs?.find(item => item.messageId === 'om_manually_replied');
      return current?.status === 'completed' ? current : null;
    });
    assert.equal(manualJob.reply?.status, 'already_replied');
    assert.equal((await fs.readFile(replyFile, 'utf8')).trim().split('\n').length, 1);
    await fs.writeFile(messageFile, JSON.stringify({
      message_id: 'om_discussed', thread_id: 'omt_discussed', chat_id: 'oc_team', chat_name: 'Team',
      content: 'bug: trang thanh toán lỗi', create_time: String(Date.now()),
      sender: { id: 'ou_reporter', name: 'Minh', sender_type: 'user' },
      mentions: [{ id: 'ou_self', name: 'Me' }],
    }));
    const humanReply = (id, content) => ({ message_id: id,
      chat_id: 'oc_team', content, create_time: String(Date.now() + 1000),
      sender: { id: 'ou_teammate', name: 'Đồng đội', sender_type: 'user' } });
    await fs.writeFile(humanReplyFile, JSON.stringify({ messageId: 'om_discussed',
      replies: [humanReply('om_human_1', 'Mình đang kiểm tra')] }));
    await post('/api/scan');
    await waitFor(async () => {
      const result = await get('/api/jobs');
      return result.jobs?.find(item => item.messageId === 'om_discussed' &&
        item.status === 'completed' && item.reply?.status === 'watching');
    });
    assert.equal((await fs.readFile(replyFile, 'utf8')).trim().split('\n').length, 1);
    await fs.writeFile(decisionFile, JSON.stringify({ send: true,
      reason: 'Có phát hiện mới từ log', reply: 'Log xác nhận lỗi 500 ở API thanh toán.' }));
    await fs.writeFile(humanReplyFile, JSON.stringify({ messageId: 'om_discussed',
      replies: [humanReply('om_human_1', 'Mình đang kiểm tra'),
        humanReply('om_human_2', 'Chưa rõ nguyên nhân')] }));
    await post('/api/scan');
    await waitFor(async () => {
      const result = await get('/api/jobs');
      return result.jobs?.find(item => item.messageId === 'om_discussed' &&
        item.reply?.status === 'sent');
    });
    assert.equal((await fs.readFile(replyFile, 'utf8')).trim().split('\n').length, 2);
    await fs.rm(humanReplyFile);
    await fs.writeFile(reviewDecisionFile,
      JSON.stringify({ verdict: 'block', reason: 'Thiếu bằng chứng về nguyên nhân' }));
    await fs.writeFile(messageFile, JSON.stringify({
      message_id: 'om_unverified', thread_id: 'omt_unverified', chat_id: 'oc_team', chat_name: 'Team',
      content: 'bug: đôi khi không gửi được tin', create_time: String(Date.now()),
      sender: { id: 'ou_reporter', name: 'Minh', sender_type: 'user' },
      mentions: [{ id: 'ou_self', name: 'Me' }],
    }));
    await post('/api/scan');
    const blocked = await waitFor(async () => {
      const result = await get('/api/jobs');
      return result.jobs?.find(item => item.messageId === 'om_unverified' &&
        item.status === 'completed' && item.reply?.status === 'review_blocked');
    });
    assert.equal(blocked.review?.approved, false);
    assert.equal((await fs.readFile(replyFile, 'utf8')).trim().split('\n').length, 2);
  } finally {
    server.kill('SIGTERM');
    await fs.rm(dir, { recursive: true, force: true });
  }
});
