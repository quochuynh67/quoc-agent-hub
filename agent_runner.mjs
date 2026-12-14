export function providerOrder(preferred = 'auto', policy = null) {
  if (!['auto', 'claude', 'codex'].includes(preferred)) throw new Error('Unknown agent');
  if (preferred === 'auto' && policy) return [policy.codingPrimary, policy.codingFallback];
  return preferred === 'codex' ? ['codex', 'claude'] : ['claude', 'codex'];
}

export function agentCommand(provider, prompt, write, extraDirs = [], imagePaths = []) {
  // --skip-git-repo-check: Codex refuses to run outside a trusted git repo, which made
  // connectivity probes fail in non-repo folders (for example the Agent Hub folder itself).
  if (provider === 'codex') return ['codex', ['exec', '--skip-git-repo-check',
    ...(write ? ['--full-auto'] : ['--sandbox', 'read-only', '--ephemeral']),
    ...extraDirs.flatMap(dir => ['--add-dir', dir]),
    ...imagePaths.flatMap(imagePath => ['--image', imagePath]), '--', prompt]];
  if (provider === 'claude') return ['claude', ['-p',
    '--permission-mode', write ? 'acceptEdits' : 'plan',
    ...extraDirs.flatMap(dir => ['--add-dir', dir]), '--',
    `${prompt}\n\nAttached local images to inspect: ${imagePaths.join(', ') || '(none)'}`]];
  throw new Error('Unknown agent');
}

export function parseAgentOutput(provider, raw) {
  const value = String(raw || '').trim();
  if (provider === 'claude') {
    try {
      const result = JSON.parse(value);
      if (result.type === 'result' && typeof result.result === 'string') {
        const usage = result.usage || {};
        return { text: result.result,
          usage: Number.isFinite(usage.input_tokens) && Number.isFinite(usage.output_tokens)
            ? { inputTokens: usage.input_tokens,
              outputTokens: usage.output_tokens,
              cachedInputTokens: usage.cache_read_input_tokens || 0,
              cacheCreationInputTokens: usage.cache_creation_input_tokens || 0,
              model: Object.keys(result.modelUsage || {})[0] || null }
            : null };
      }
    } catch { /* Older CLI or test double returns plain text. */ }
  }
  if (provider === 'codex') {
    const events = value.split('\n').map(line => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean);
    const final = events.filter(event => event.type === 'item.completed' &&
      event.item?.type === 'agent_message').at(-1);
    const turn = events.findLast(event => event.type === 'turn.completed');
    if (final?.item?.text) {
      const usage = turn?.usage || {};
      return { text: final.item.text,
        usage: Number.isFinite(usage.input_tokens) && Number.isFinite(usage.output_tokens)
          ? { inputTokens: usage.input_tokens,
            outputTokens: usage.output_tokens,
            cachedInputTokens: usage.cached_input_tokens || 0,
            cacheCreationInputTokens: 0, model: null }
          : null };
    }
  }
  return { text: value, usage: null };
}

export function providerUnavailable(error) {
  const message = String(error?.message || error).toLowerCase();
  return /\b(quota|usage limit|rate.?limit|too many requests|429|402|credit|billing|overloaded|capacity|model not found|invalid model|unsupported model|invalid api.?key|invalid token|invalid credential|unauthorized|not logged in|authentication failed|auth token expired|enoent|command not found)\b/i.test(message);
}

export async function withProviderFallback(preferred, invoke, {
  onAttempt = () => {}, canRetry = async () => true, unavailableUntil = new Map(),
  policy = null, pinned = false,
  now = () => Date.now(),
} = {}) {
  // A pinned task runs only on its chosen CLI: no cross-CLI fallback.
  const order = pinned ? [preferred] : providerOrder(preferred, policy);
  const available = order.filter(provider => (unavailableUntil.get(provider) || 0) <= now());
  const choices = available.length ? available : order;
  let lastError;
  for (const [index, provider] of choices.entries()) {
    onAttempt(provider);
    try { return { result: await invoke(provider), provider }; }
    catch (error) {
      lastError = error;
      if (!providerUnavailable(error) || index === choices.length - 1 ||
          !(await canRetry())) throw error;
      unavailableUntil.set(provider, now() + 15 * 60_000);
    }
  }
  throw lastError;
}
