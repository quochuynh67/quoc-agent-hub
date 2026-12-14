import test from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeBug, messageScanKey, wasMessageSeen,
  parseWorkTriage, needsFullstackDeveloper, routeAssistantWork } from './work_intent.mjs';

test('new work sources have separate scan IDs and old Lark scans remain recognized', () => {
  const lark = { source: 'lark_personal', id: 'm1' };
  const slack = { source: 'slack', id: 'm1' };
  assert.notEqual(messageScanKey(lark), messageScanKey(slack));
  assert.equal(wasMessageSeen(lark, new Set(['m1'])), true);
  assert.equal(wasMessageSeen(slack, new Set(['m1'])), false);
  assert.equal(looksLikeBug('Ứng dụng bị lỗi đăng nhập'), true);
  assert.equal(looksLikeBug('API này hoạt động như thế nào?'), false);
});

test('triage only allows a concrete fix or implementation in an approved repo', () => {
  const repos = [{ name: 'backend' }];
  assert.equal(parseWorkTriage(JSON.stringify({ kind: 'bug', action: 'fix',
    repo: 'backend', reason: 'failing test in login handler' }), repos).action, 'fix');
  assert.equal(parseWorkTriage(JSON.stringify({ kind: 'question', action: 'fix',
    repo: 'backend', reason: 'asked about API' }), repos).action, 'reply');
  assert.equal(parseWorkTriage(JSON.stringify({ kind: 'bug', action: 'fix',
    repo: 'unknown', reason: 'error log' }), repos).action, 'reply');
  assert.equal(parseWorkTriage('unstructured result', repos).action, 'reply');
});


test('routes coding work to Fullstack and ordinary discussion to Lark Culi', () => {
  assert.equal(needsFullstackDeveloper('Sửa bug đăng nhập trong backend'), true);
  assert.equal(needsFullstackDeveloper('Implement feature mới và deploy staging'), true);
  assert.equal(needsFullstackDeveloper('Hôm nay nhóm mình họp lúc nào?'), false);
  assert.equal(needsFullstackDeveloper('Nhờ bạn giải thích quyết định trong thread này'), false);
  assert.equal(needsFullstackDeveloper('Argo CD app nào đang chạy bản production?'), true);
  assert.equal(needsFullstackDeveloper('Xem pipeline GitLab và pod Kubernetes'), true);
  assert.equal(routeAssistantWork('Có cập nhật gì chưa?', [
    { text: 'Bug đăng nhập trên production, trace id abc' },
  ]), 'fullstack');
  assert.equal(routeAssistantWork('Cảm ơn nhé', [
    { text: 'Bug đăng nhập trên production' },
  ]), 'larkCuli');
});
