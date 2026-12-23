import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeModelPolicy, reviewerCatalog, reviewerCommand,
  verifyWithRounds, reviewPrompt, agentRoleForTask, claudeModelForTask, modelForTask } from './model_policy.mjs';

test('private introduction review checks sender direction separately from document', () => {
  const prompt = reviewPrompt('direct_intro', 'Quoc sends a document to Kane',
    'Mình gửi bạn tài liệu này nhé.');
  assert.match(prompt, /short private-message introduction/);
  assert.match(prompt, /does not reverse who sends the document/);
});

test('model policy validates writer, reviewer adapters and bounded rounds', () => {
  const policy = normalizeModelPolicy({ codingPrimary: 'codex',
    reviewers: ['claude', 'grok'], maxRounds: 3 });
  assert.equal(policy.codingFallback, 'claude');
  assert.deepEqual(policy.reviewers, ['claude', 'grok']);
  assert.throws(() => normalizeModelPolicy({ reviewers: ['unknown'] }), /adapter/);
  assert.throws(() => normalizeModelPolicy({ maxRounds: 5 }), /1 đến 3/);
  assert.ok(reviewerCatalog().some(item => item.id === 'antigravity'));
  const [, grokArgs] = reviewerCommand('grok', 'Review patch');
  assert.deepEqual(grokArgs.slice(0, 4), ['-p', 'Review patch', '--tools',
    'read_file,grep,list_dir']);
  const [, codexArgs] = reviewerCommand('codex', 'Review patch', [], '/tmp/last-message');
  assert.deepEqual(codexArgs.slice(-4), [
    '--output-last-message', '/tmp/last-message', '--', 'Review patch']);
  const [, customArgs] = reviewerCommand('custom', 'Review patch', [
    { id: 'custom', command: 'custom-cli', reviewArgs: ['check', '{prompt}'] },
  ]);
  assert.deepEqual(customArgs, ['check', 'Review patch']);
});

test('reviewers force a revision and approve only after every reviewer agrees', async () => {
  const calls = [];
  const result = await verifyWithRounds({ kind: 'reply', candidate: 'Claim A',
    context: 'Question', policy: normalizeModelPolicy({
      reviewers: ['codex', 'grok'], maxRounds: 2 }),
    review: async (id, prompt) => {
      calls.push([id, prompt.includes('Claim B')]);
      if (id === 'grok' && !prompt.includes('Claim B')) {
        return JSON.stringify({ verdict: 'block', reason: 'Claim A unverified' });
      }
      return JSON.stringify({ verdict: 'approve', reason: 'Supported' });
    },
    revise: async (_, problems) => {
      assert.match(problems.join(' '), /unverified/);
      return 'Claim B';
    },
  });
  assert.equal(result.approved, true);
  assert.equal(result.candidate, 'Claim B');
  assert.equal(result.checks.length, 4);
  assert.deepEqual(calls.map(([id]) => id), ['codex', 'grok', 'codex', 'grok']);
});

test('unavailable reviewer is not a block; no responding reviewer passes as unverified', async () => {
  const result = await verifyWithRounds({ kind: 'patch', candidate: 'diff',
    context: 'bug', policy: normalizeModelPolicy({ reviewers: ['grok'], maxRounds: 1 }),
    review: async () => { throw new Error('authentication required'); },
    revise: async () => { throw new Error('must not revise'); },
  });
  assert.equal(result.approved, true);
  assert.equal(result.unverified, true);
  assert.match(result.checks[0].reason, /authentication required/);
  assert.equal(result.checks[0].verdict, 'unavailable');
});

test('a real block from a responding reviewer still blocks', async () => {
  const result = await verifyWithRounds({ kind: 'reply', candidate: 'x',
    context: 'c', policy: normalizeModelPolicy({ reviewers: ['codex', 'grok'], maxRounds: 1 }),
    review: async id => id === 'codex'
      ? JSON.stringify({ verdict: 'block', reason: 'sai' })
      : (() => { throw new Error('not signed in'); })(),
    revise: async () => { throw new Error('no revise'); },
  });
  assert.equal(result.approved, false);
});

test('task model pins are validated and only explicit pins are stored', async () => {
  const { normalizeModelPolicy, pinnedProvider } = await import('./model_policy.mjs');
  const policy = normalizeModelPolicy({ codingPrimary: 'claude', reviewers: ['codex'],
    taskModels: { chat_task: 'claude', draft: 'auto' } });
  assert.deepEqual(policy.taskModels, { chat_task: 'claude' });
  assert.equal(pinnedProvider(policy, 'chat_task'), 'claude');
  assert.equal(pinnedProvider(policy, 'draft'), null);
  assert.throws(() => normalizeModelPolicy({ codingPrimary: 'claude', reviewers: ['codex'],
    taskModels: { solve: 'codex' } }), /không hỗ trợ/);
});

test('roles move to whichever CLI is ready and reviewers exclude the coder', async () => {
  const { normalizeModelPolicy, resolveRoles } = await import('./model_policy.mjs');
  const policy = normalizeModelPolicy({ codingPrimary: 'claude', reviewers: ['codex'], reviewCount: 2 });
  const all = { reviewerIds: ['codex', 'antigravity', 'grok'] };
  assert.deepEqual(resolveRoles(policy, { ...all, ready: () => true }),
    { coder: 'claude', reviewers: ['codex', 'antigravity'], selfReview: false, degraded: false, target: 2 });
  // Claude out of quota: Codex writes, Claude is no longer a reviewer candidate for its own work.
  const noClaude = resolveRoles(policy, { ...all, ready: id => id !== 'claude' });
  assert.equal(noClaude.coder, 'codex');
  assert.equal(noClaude.degraded, true);
  assert.ok(!noClaude.reviewers.includes('codex'));
  assert.deepEqual(noClaude.reviewers, ['antigravity', 'grok']);
  // The producer is excluded from reviewing its own output.
  assert.ok(!resolveRoles(policy, { ...all, ready: () => true, exclude: ['codex'] })
    .reviewers.includes('codex'));
});

test('self-review is off by default and used only when no other CLI can review', async () => {
  const { normalizeModelPolicy, resolveRoles } = await import('./model_policy.mjs');
  const off = normalizeModelPolicy({ codingPrimary: 'claude', reviewers: [] });
  assert.equal(off.allowSelfReview, false);
  const none = { reviewerIds: ['codex'], ready: id => id === 'claude' };
  assert.deepEqual(resolveRoles(off, none).reviewers, []);
  const on = normalizeModelPolicy({ codingPrimary: 'claude', reviewers: [], allowSelfReview: true });
  const roles = resolveRoles(on, none);
  assert.deepEqual(roles.reviewers, ['claude']);
  assert.equal(roles.selfReview, true);
  // When another CLI is ready, it is used and self-review is not.
  const other = resolveRoles(on, { reviewerIds: ['codex'], ready: () => true });
  assert.equal(other.selfReview, false);
  assert.deepEqual(other.reviewers, ['codex']);
});


test('Lark Culi defaults to Haiku and Fullstack work to Opus', () => {
  const policy = normalizeModelPolicy({ reviewers: ['codex'] });
  assert.equal(policy.larkCuliProvider, 'claude');
  assert.equal(claudeModelForTask(policy, 'lark_agent'), 'claude-haiku-4-5-20251001');
  assert.equal(claudeModelForTask(policy, 'analyze', { fastChat: true }), 'claude-haiku-4-5-20251001');
  assert.equal(claudeModelForTask(policy, 'analyze'), 'opus');
  assert.equal(claudeModelForTask(policy, 'code_task'), 'opus');
  assert.equal(claudeModelForTask(policy, 'solve'), 'opus');
  assert.equal(agentRoleForTask('group_document'), 'larkCuli');
  assert.equal(normalizeModelPolicy({ taskModels: { lark_agent: 'claude' } }).taskModels.lark_agent, undefined);
  const versioned = normalizeModelPolicy({ larkCuliModel: 'claude-haiku-4-5-20251001', fullstackModel: 'claude-opus-4-5-20251101' });
  assert.equal(claudeModelForTask(versioned, 'lark_agent'), 'claude-haiku-4-5-20251001');
  assert.equal(claudeModelForTask(versioned, 'solve'), 'claude-opus-4-5-20251101');
  const codexVersioned = normalizeModelPolicy({ larkCuliCodexModel: 'gpt-5.1-codex-mini', fullstackCodexModel: 'gpt-5.1-codex' });
  assert.equal(modelForTask(codexVersioned, 'lark_agent', 'codex'), 'gpt-5.1-codex-mini');
  assert.equal(modelForTask(codexVersioned, 'solve', 'codex'), 'gpt-5.1-codex');
  assert.equal(modelForTask(policy, 'solve', 'codex'), null);
  assert.throws(() => normalizeModelPolicy({ larkCuliModel: 'bad model' }), /Tên model Claude/);
  assert.throws(() => normalizeModelPolicy({ fullstackModel: '' }), /Tên model Claude/);
  assert.equal(claudeModelForTask(normalizeModelPolicy({ fullstackModel: 'default' }), 'solve'), null);
});
