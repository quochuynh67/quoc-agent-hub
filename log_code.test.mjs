import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseCaller, resolveCodeRefs, formatLogEvidence } from './log_code.mjs';
import { parseLogLine } from './grafana_loki.mjs';

test('CallerFunc and CallerPath map to repo, package and line', () => {
  const caller = parseCaller('conversation_automation.go:214:',
    '[cs-chat-storage-svc/internal/usecase.ConversationUsecase.ProcessVisitorNoReplyTooLong]');
  assert.deepEqual(caller, { repo: 'cs-chat-storage-svc', pkgDir: 'internal/usecase',
    file: 'conversation_automation.go', line: 214,
    symbol: 'ConversationUsecase.ProcessVisitorNoReplyTooLong', method: 'ProcessVisitorNoReplyTooLong' });
  assert.equal(parseCaller('x.go:1:', 'no-slash'), null);
});

test('JSON log lines expose level, caller, trace and content', () => {
  const parsed = parseLogLine(JSON.stringify({ Level: 'INFO', CallerPath: 'grpc.go:118:',
    CallerFunc: '[cs-agent-svc/internal/cmd.f]', TraceId: 'abc', Content: 'hello' }));
  assert.equal(parsed.level, 'INFO');
  assert.equal(parsed.traceId, 'abc');
  assert.equal(parsed.content, 'hello');
  assert.equal(parseLogLine('plain text').content, 'plain text');
});

test('resolves a log caller to a snippet inside the configured repo', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'loki-code-'));
  await fs.mkdir(path.join(root, 'internal/usecase'), { recursive: true });
  const body = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n');
  await fs.writeFile(path.join(root, 'internal/usecase/conversation_automation.go'), body);
  const refs = await resolveCodeRefs([{ caller: 'conversation_automation.go:14:',
    callerFunc: '[cs-chat-storage-svc/internal/usecase.ConversationUsecase.Run]' }],
  [{ name: 'cs-chat-storage-svc', path: root }]);
  assert.equal(refs[0].found, true);
  assert.equal(refs[0].file, 'internal/usecase/conversation_automation.go');
  assert.match(refs[0].snippet, /14 > line 14/);
  await fs.rm(root, { recursive: true, force: true });
});

test('unknown repo yields an unresolved reference instead of failing', async () => {
  const refs = await resolveCodeRefs([{ caller: 'x.go:3:', callerFunc: '[other-svc/pkg.F]' }], []);
  assert.equal(refs[0].found, false);
});

test('evidence text is ordered and carries the code reference', () => {
  const text = formatLogEvidence({ expression: 'e', count: 1, identifier: { kind: 'trace' },
    services: ['a'], lines: [{ time: '2026-12-10T07:00:00.000Z', service: 'a', level: 'ERROR',
      caller: 'x.go:1:', content: 'boom' }] }, [{ repo: 'r', file: 'f.go', line: 1, func: 'F', found: true,
      snippet: '    1 > code' }]);
  assert.match(text, /Service theo thời gian: a/);
  assert.match(text, /r\/f\.go:1 \(F\)/);
});
