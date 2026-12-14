import test from 'node:test';
import assert from 'node:assert/strict';
import { cliCatalog, inspectClis } from './cli_inventory.mjs';

test('CLI inventory distinguishes missing, authenticated, and status-only tools', async () => {
  const calls = [];
  const cli = await inspectClis(async (command, args, options) => {
    calls.push([command, args, options]);
    if (command === 'claude' && args[0] === 'auth') return '{"loggedIn":false}';
    if (command === 'codex' && args[0] === 'login') return 'Logged in using ChatGPT';
    if (['agy', 'grok', 'kiro-cli'].includes(command)) throw new Error('spawn ENOENT');
    if (command === 'my-cli') return 'my-cli v1';
    return `${command} 1.0`;
  }, [{ id: 'my-cli', name: 'My CLI', command: 'my-cli' }]);
  const byId = Object.fromEntries(cli.map(item => [item.id, item]));
  assert.equal(byId.claude.status, 'auth_required');
  assert.equal(byId.codex.status, 'ready');
  assert.equal(byId.antigravity.status, 'missing');
  assert.equal(byId['my-cli'].status, 'installed');
  assert.equal(byId['my-cli'].integrated, false);
  assert.ok(calls.some(([command, args]) => command === 'claude' && args[0] === 'auth'));
  assert.ok(calls.some(([command, args, options]) => command === 'codex' &&
    args[0] === 'login' && options.includeStderr === true));
  assert.ok(cliCatalog().some(item => item.id === 'kiro'));
});
