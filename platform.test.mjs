import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCommand } from './platform.mjs';

test('non-Windows commands pass through unchanged', () => {
  assert.deepEqual(resolveCommand('codex', { platform: 'darwin' }), { command: 'codex', prefix: [] });
});

test('Windows npm shim runs its JavaScript entry with Node, not a shell', () => {
  const shim = 'C:\\npm\\codex.cmd';
  const files = {
    [shim]: '@ECHO off\r\n"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n',
  };
  const result = resolveCommand('codex', { platform: 'win32', pathEnv: 'C:\\npm',
    nodePath: 'C:\\node.exe', exists: file => file in files, readText: file => files[file] });
  assert.equal(result.command, 'C:\\node.exe');
  assert.deepEqual(result.prefix, ['C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js']);
});

test('Windows .exe is preferred and explicit paths are left alone', () => {
  const exists = file => file === 'C:\\bin\\git.exe';
  assert.deepEqual(resolveCommand('git', { platform: 'win32', pathEnv: 'C:\\bin', exists }),
    { command: 'C:\\bin\\git.exe', prefix: [] });
  assert.deepEqual(resolveCommand('C:\\tools\\x.exe', { platform: 'win32' }),
    { command: 'C:\\tools\\x.exe', prefix: [] });
});
