import test from 'node:test';
import assert from 'node:assert/strict';
import { documentUrl, requestedDocumentUrl } from './lark_document_request.mjs';

test('uses a shared Lark wiki link in the current request or recent chat', () => {
  const url = 'https://cj62s8fxu2l.sg.larksuite.com/wiki/Wjjow9zqBi4yXnkTcaIlIyzLgqd';
  assert.equal(documentUrl(`tóm tắt lại 2.10.9 giúp tôi ${url}`), url);
  assert.equal(requestedDocumentUrl({ text: 'tóm tắt lại 2.10.9 giúp tôi' },
    [{ text: `Tài liệu: ${url}` }]), url);
  assert.equal(requestedDocumentUrl({ text: 'bug 2.10.9' },
    [{ text: url }]), null);
});

test('rejects lookalike or unrelated document links', () => {
  assert.equal(documentUrl('https://larksuite.com.evil.test/wiki/abc'), null);
  assert.equal(documentUrl('https://cj62s8fxu2l.sg.larksuite.com/login'), null);
});
