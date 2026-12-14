import test from 'node:test';
import assert from 'node:assert/strict';
import { assistantCommand, numberedChoice, contactListText,
  contactAnswerText, answersPendingStep } from './assistant_commands.mjs';

test('recognizes contact, message and document commands without treating ordinary bug reports as commands', () => {
  assert.deepEqual(assistantCommand('gởi tôi contact trong company'), { kind: 'contacts' });
  assert.deepEqual(assistantCommand('tìm Quốc'), { kind: 'find_contact', query: 'Quốc' });
  assert.deepEqual(assistantCommand('Kane là ai'),
    { kind: 'who_is_contact', query: 'Kane' });
  assert.deepEqual(assistantCommand('Kane là ai vậy?'),
    { kind: 'who_is_contact', query: 'Kane' });
  assert.deepEqual(assistantCommand('Kane thuộc team nào?'),
    { kind: 'who_is_contact', query: 'Kane' });
  assert.deepEqual(assistantCommand('gửi tin nhắn cho Quốc: Mình gửi bản cập nhật'),
    { kind: 'send_message', recipient: 'Quốc', body: 'Mình gửi bản cập nhật' });
  assert.deepEqual(assistantCommand('Gởi tin nhắn cho Kane giúp tôi, nội dung là hẹ hẹ hẹ'),
    { kind: 'send_message', recipient: 'Kane', body: 'hẹ hẹ hẹ' });
  assert.deepEqual(assistantCommand('gởi tin nhắn cho Maris là hẹ hẹ hẹ'),
    { kind: 'send_message', recipient: 'Maris', body: 'hẹ hẹ hẹ' });
  assert.deepEqual(assistantCommand('gởi Hello cho Maris'),
    { kind: 'send_message', recipient: 'Maris', body: 'Hello' });
  assert.deepEqual(assistantCommand('phân tích bug https://applink.larksuite.com/client/message/link/open?token=abc%3D'),
    { kind: 'analyze_lark_link',
      url: 'https://applink.larksuite.com/client/message/link/open?token=abc%3D', quote: '' });
  assert.deepEqual(assistantCommand('trích: Khách báo không đăng nhập được trong phiên mới'),
    { kind: 'lark_message_quote', quote: 'Khách báo không đăng nhập được trong phiên mới' });
  assert.deepEqual(assistantCommand('trả lời thread'), { kind: 'reply_analyzed_thread' });
  assert.deepEqual(assistantCommand('gởi tin nhắn cho Kane tài liệu này, hãy tóm tắt rồi gởi https://example.larksuite.com/wiki/abc'),
    { kind: 'summarize_send_document', recipient: 'Kane',
      url: 'https://example.larksuite.com/wiki/abc' });
  assert.deepEqual(assistantCommand('tóm tắt và gởi tài liệu này cho Maris giúp tôi https://example.larksuite.com/wiki/abc'),
    { kind: 'summarize_send_document', recipient: 'Maris',
      url: 'https://example.larksuite.com/wiki/abc' });
  assert.deepEqual(assistantCommand('tóm tắt và gởi tài liệu này cho Maris giúp tôi'),
    { kind: 'summarize_send_document', recipient: 'Maris', url: '' });
  assert.deepEqual(assistantCommand('tài liệu này https://example.larksuite.com/wiki/abc'),
    { kind: 'shared_document', url: 'https://example.larksuite.com/wiki/abc' });
  assert.deepEqual(assistantCommand('gởi tài liệu 2.10.9 cho Quốc'),
    { kind: 'send_document', title: '2.10.9', recipient: 'Quốc' });
  assert.deepEqual(assistantCommand('tìm tài liệu về Telegram'),
    { kind: 'group_document', mode: 'search', query: 'Telegram' });
  assert.deepEqual(assistantCommand('tài liệu nào có từ khóa Telegram?'),
    { kind: 'group_document', mode: 'search', query: 'Telegram' });
  assert.deepEqual(assistantCommand('tìm từ khóa Telegram nằm ở tài liệu nào?'),
    { kind: 'group_document', mode: 'search', query: 'Telegram' });
  assert.deepEqual(assistantCommand('tóm tắt tài liệu Version 2.10.9'),
    { kind: 'group_document', mode: 'summary', query: 'Version 2.10.9' });
  assert.deepEqual(assistantCommand('tài liệu nói về tính năng telegram là ở phiên bản nào của dự án Wellytalk'),
    { kind: 'group_document', mode: 'version', query: 'telegram' });
  assert.equal(assistantCommand('Bug pre-chat form không hiện'), null);
});

test('contact answer uses verified directory fields and does not invent a role', () => {
  const answer = contactAnswerText([{ name: 'Kane Nguyen',
    department: 'Software Testing', email: 'khoa.nguyen@stacktech.org',
    hasChatted: true }], 'Kane');
  assert.match(answer, /Kane Nguyen thuộc Software Testing/);
  assert.match(answer, /khoa.nguyen@stacktech.org/);
  assert.doesNotMatch(answer, /QA lead|quản lý/);
});

test('numbered disambiguation refuses invalid choices', () => {
  assert.equal(numberedChoice('chọn 2', 3), 1);
  assert.equal(numberedChoice('4', 3), -1);
  assert.equal(numberedChoice('đồng ý', 3), -1);
});

test('recent contacts are not presented as the complete company directory', () => {
  assert.match(contactListText([{ name: 'Quốc' }], { recentOnly: true }),
    /chưa xác minh đây là toàn bộ danh bạ công ty/);
});

test('plain requests for the Lark contact list are recognized', () => {
  assert.deepEqual(assistantCommand('cho tôi xin contact trong lark'), { kind: 'contacts' });
  assert.deepEqual(assistantCommand('xem danh bạ'), { kind: 'contacts' });
});

test('a trailing number answers the picker even after an @mention', () => {
  assert.equal(numberedChoice("@Quoc Huynh's AI Assistant 1", 10), 0);
  assert.equal(numberedChoice('cái số 1', 10), 0);
  assert.equal(numberedChoice('phiên bản 2.10.9', 10), -1);
  assert.equal(numberedChoice('1', 3), 0);
  assert.equal(numberedChoice('9', 3), -1);
});

test('a pending step is answered only by a short or matching reply', () => {
  assert.equal(answersPendingStep('person', '2'), true);
  assert.equal(answersPendingStep('person', 'Tim'), true);
  assert.equal(answersPendingStep('person', 'bug này có liên quan gì với Frontend không'), false);
  assert.equal(answersPendingStep('document', 'cái số 1'), true);
  assert.equal(answersPendingStep('content', 'Nội dung: chào em'), true);
  assert.equal(answersPendingStep('content', 'We received significant concerns about chats'), false);
});

test('summarising the chat is not a document search', () => {
  assert.equal(assistantCommand('tóm tắt lại nhóm này chat gì cho tôi, nhiều quá không đọc hết được')?.kind, 'chat_summary');
  assert.equal(assistantCommand('tóm tắt tài liệu bảo mật')?.kind, 'group_document');
});

test('group post command separates the group, thread name and body', () => {
  const parsed = assistantCommand('gửi tin nhắn vào nhóm IMPORTANT NOTICE, vào chat thread Bella AI Bot chào mọi người, đây là tin nhắn tự động');
  assert.equal(parsed.kind, 'group_post');
  assert.equal(parsed.group, 'IMPORTANT NOTICE');
  assert.equal(parsed.threadAndBody, 'Bella AI Bot chào mọi người, đây là tin nhắn tự động');
});

test('new owner commands parse: code task, branch push, payslip check, weekly summary', () => {
  assert.deepEqual(assistantCommand('sửa code cs-frontend: thêm nút tải lại danh sách')?.kind, 'code_task');
  assert.equal(assistantCommand('sửa code cs-frontend: thêm nút tải lại')?.repo, 'cs-frontend');
  assert.deepEqual(assistantCommand('đẩy nhánh agent-hub/ab12cd'), { kind: 'push_branch', branch: 'agent-hub/ab12cd' });
  assert.deepEqual(assistantCommand('kiểm tra bản lương của Bella'), { kind: 'payslip_check', person: 'Bella' });
  assert.equal(assistantCommand('tổng kết tuần này')?.kind, 'weekly_summary');
});

test('read-only Lark commands parse and do not steal contact lookups', () => {
  assert.deepEqual(assistantCommand('tìm tin webp trong nhóm IMPORTANT NOTICE'),
    { kind: 'lark_search_messages', query: 'webp', group: 'IMPORTANT NOTICE' });
  assert.deepEqual(assistantCommand('tìm nhóm IMPORTANT'), { kind: 'lark_search_chats', query: 'IMPORTANT' });
  assert.deepEqual(assistantCommand('đọc 10 tin gần nhất trong nhóm QuocTestGroup'),
    { kind: 'lark_read_group', count: 10, group: 'QuocTestGroup' });
  assert.deepEqual(assistantCommand('tìm Quốc'), { kind: 'find_contact', query: 'Quốc' });
});

test('reading a direct chat with a person parses separately from group reads', () => {
  assert.deepEqual(assistantCommand('đọc 10 tin riêng của Bella'), { kind: 'lark_read_direct', count: 10, person: 'Bella' });
  assert.deepEqual(assistantCommand('đọc tin nhắn của Bella'), { kind: 'lark_read_direct', count: 20, person: 'Bella' });
  assert.equal(assistantCommand('đọc 10 tin gần nhất trong nhóm QuocTestGroup').kind, 'lark_read_group');
});

test('questions about a private chat route to the Lark agent', () => {
  assert.deepEqual(assistantCommand('tôi và bella xưng hô thế nào'), { kind: 'lark_question', person: 'bella', question: 'tôi và bella xưng hô thế nào' });
  assert.equal(assistantCommand('bug này có liên quan gì với Frontend không'), null);
});

test('simple conversational requests take the fast chat path; research words do not', async () => {
  const { isSimpleChat } = await import('./assistant_commands.mjs');
  assert.equal(isSimpleChat('tạo quote cho có động lực hôm nay'), true);
  assert.equal(isSimpleChat('chào bạn'), true);
  assert.equal(isSimpleChat('ok đọc đi'), true);
  assert.equal(isSimpleChat('bug nút gửi bị mờ trên trang chat'), false);
  assert.equal(isSimpleChat('kiểm tra log lỗi này giúp mình'), false);
  assert.equal(isSimpleChat('xem https://example.com giúp mình'), false);
  assert.equal(isSimpleChat(''), false);
});

test('điền form đánh giá do leader gửi là việc hành chính, không phải bug', () => {
  assert.deepEqual(assistantCommand('Leader vừa gửi và kêu điền đánh giá, bạn giúp tôi kiểm tra lại đánh giá lần trước và điền vào lại được không').kind, 'form_task');
  assert.deepEqual(assistantCommand('điền form KPI giúp mình').kind, 'form_task');
  assert.notEqual(assistantCommand('form đăng ký bị lỗi khi submit, điền vào thì crash')?.kind, 'form_task');
});
