import test from 'node:test';
import assert from 'node:assert/strict';
import { agentCommand, parseAgentOutput, providerOrder, providerUnavailable,
  withProviderFallback } from './agent_runner.mjs';

test('Claude is the default for analysis and implementation; Codex is the fallback', async () => {
  assert.deepEqual(providerOrder('auto'), ['claude', 'codex']);
  const attempts = [];
  const response = await withProviderFallback('auto', async provider => {
    attempts.push(provider);
    if (provider === 'claude') throw new Error('Usage limit reached');
    return 'done';
  });
  assert.equal(response.result, 'done');
  assert.equal(response.provider, 'codex');
  assert.deepEqual(attempts, ['claude', 'codex']);
});

test('saved coding policy changes the automatic writer order', async () => {
  const policy = { codingPrimary: 'codex', codingFallback: 'claude' };
  assert.deepEqual(providerOrder('auto', policy), ['codex', 'claude']);
  const attempts = [];
  await withProviderFallback('auto', async id => {
    attempts.push(id);
    if (id === 'codex') throw new Error('quota exceeded');
    return 'fixed';
  }, { policy });
  assert.deepEqual(attempts, ['codex', 'claude']);
});

test('does not run a second writer after partial source changes', async () => {
  const attempts = [];
  await assert.rejects(withProviderFallback('auto', async provider => {
    attempts.push(provider);
    throw new Error('rate limit');
  }, { canRetry: async () => false }), /rate limit/);
  assert.deepEqual(attempts, ['claude']);
});

test('fallback covers invalid credentials and unavailable CLI, not code errors', () => {
  assert.equal(providerUnavailable(new Error('Invalid API key')), true);
  assert.equal(providerUnavailable(new Error('spawn claude ENOENT')), true);
  assert.equal(providerUnavailable(new Error('TypeScript failed tests')), false);
});

test('both CLIs receive the prompt after option terminator', () => {
  for (const provider of ['claude', 'codex']) {
    const [, args] = agentCommand(provider, 'Read source', false, ['/repo/backend']);
    assert.equal(args.at(-2), '--');
    assert.match(args.at(-1), /Read source/);
  }
});

test('reads actual token usage from CLI output and preserves plain text fallback', () => {
  const claude = parseAgentOutput('claude', JSON.stringify({ type: 'result',
    result: 'Đã kiểm tra', usage: { input_tokens: 120, output_tokens: 30,
      cache_read_input_tokens: 20, cache_creation_input_tokens: 40 }, modelUsage: { 'claude-sonnet': {} } }));
  assert.equal(claude.text, 'Đã kiểm tra');
  assert.deepEqual(claude.usage, { inputTokens: 120, outputTokens: 30,
    cachedInputTokens: 20, cacheCreationInputTokens: 40, model: 'claude-sonnet' });
  const codex = parseAgentOutput('codex', [
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Xong' } }),
    JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 50,
      cached_input_tokens: 10, output_tokens: 8 } }),
  ].join('\n'));
  assert.equal(codex.text, 'Xong');
  assert.equal(codex.usage.cacheCreationInputTokens, 0);
  assert.equal(codex.usage.outputTokens, 8);
  assert.equal(parseAgentOutput('claude', 'plain').usage, null);
});

test('pinned task runs only on its CLI and does not fall back', async () => {
  const calls = [];
  const quota = new Error('usage limit reached');
  await assert.rejects(withProviderFallback('claude', async provider => {
    calls.push(provider);
    throw quota;
  }, { pinned: true, policy: { codingPrimary: 'codex', codingFallback: 'claude' } }), /usage limit/);
  assert.deepEqual(calls, ['claude']);
});
