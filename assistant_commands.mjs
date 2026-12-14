// Tin trò chuyện đơn giản (chào, quote, cảm ơn...) không cần điều tra code, log hay tài liệu.
// Sai hướng luôn về phía chậm hơn: nếu có bất kỳ dấu hiệu việc cần tra cứu thì trả false.
const needsResearch = /(bug|lỗi|loi|error|crash|code|repo|log|trace|cid|tính năng|tinh nang|feature|fix|sửa|sua|meegle|tài liệu|tai lieu|document|doc|wiki|api|server|deploy|pipeline|ci\/cd|argo|kubernetes|k8s|pod|namespace|production|staging|uat|màn hình|man hinh|ảnh|anh|screenshot|link|url|nhóm|nhom|tin nhắn|tin nhan|xưng hô|xung ho|chat|thread|kiểm tra|kiem tra|phân tích|phan tich|điều tra|dieu tra|nguyên nhân|nguyen nhan|lark|gitlab|commit|mr|pr|bifrost|grafana|loki|bảng lương|luong|payslip)/iu;
export function isSimpleChat(text) {
  const value = String(text || '').trim();
  return value.length > 0 && value.length <= 240 && !/https?:\/\//i.test(value) && !needsResearch.test(value);
}

export function assistantCommand(input) {
  const text = String(input || '').trim().replace(/\s+/g, ' ');
  if (!text || text.length > 2000) return null;
  const larkLink = text.match(/https:\/\/(?:applink\.larksuite\.com|applink\.feishu\.cn)\/client\/(?:message\/link|thread|chat)\/open\?[^\s<>"')]+/iu)?.[0];
  if (larkLink && (text === larkLink || /(?:phân tích|điều tra|kiểm tra|xem|analy[sz]e|bug|thread|tin nhắn)/iu.test(text))) {
    const quote = text.match(/(?:trích|nội dung tin|quote)\s*[:：]\s*(.{12,400})$/iu)?.[1]?.trim() || '';
    return { kind: 'analyze_lark_link', url: larkLink.replace(/[.,;!?]+$/, ''), quote };
  }
  if (/^(?:trả lời|reply|gửi bản nháp)(?:\s+(?:vào|trong|ở))?\s+(?:thread|luồng|tin gốc)[.!?]*$/iu.test(text)) {
    return { kind: 'reply_analyzed_thread' };
  }
  const quoteOnly = text.match(/^(?:trích|nội dung tin|quote)\s*[:：]\s*(.{12,400})$/iu);
  if (quoteOnly) return { kind: 'lark_message_quote', quote: quoteOnly[1].trim() };
  if (/(?:contact|danh bạ|đồng nghiệp|nhân viên).*(?:company|công ty)|(?:company|công ty).*(?:contact|danh bạ|đồng nghiệp|nhân viên)/iu.test(text)) {
    return { kind: 'contacts' };
  }
  // "cho tôi xin contact trong lark", "xem danh bạ", "liệt kê contact" → danh sách contact Lark.
  if (/^(?:cho\s+(?:tôi|mình|em|anh)\s+)?(?:xin\s+|lấy\s+|xem\s+|liệt kê\s+|list\s+|show\s+)?(?:danh sách\s+)?(?:contact|danh bạ)(?:\s+(?:trong|của|ở|từ)\s+(?:lark|công ty|company))?[.!?]*$/iu.test(text)) {
    return { kind: 'contacts' };
  }
  // Đọc Lark (chỉ đọc): tìm tin, tìm nhóm, đọc tin gần nhất của nhóm.
  // Chỉ khi nói rõ "tin nhắn" hoặc "tin" mới là tìm tin; "tìm Quốc" vẫn là tra contact.
  const larkSearch = text.match(/^(?:hãy\s+)?tìm\s+(?:tin nhắn|tin)\s+(?:có\s+|chứa\s+)?[“"]?(.+?)[”"]?(?:\s+trong\s+nhóm\s+(.+?))?[.?!]*$/iu);
  if (larkSearch && larkSearch[1].trim().length >= 2) {
    return { kind: 'lark_search_messages', query: larkSearch[1].trim(), group: larkSearch[2]?.trim() || null };
  }
  const larkChats = text.match(/^(?:hãy\s+)?tìm\s+nhóm\s+(.+?)[.?!]*$/iu);
  if (larkChats) return { kind: 'lark_search_chats', query: larkChats[1].trim() };
  // Đọc tin nhắn riêng (DM) với một người (chỉ đọc): "đọc 10 tin riêng của Bella", "đọc tin nhắn của Bella".
  const larkDirect = text.match(/^(?:hãy\s+)?(?:đọc|xem)\s+(?:(\d{1,2})\s+)?tin(?:\s+nhắn)?(?:\s+(?:riêng|cá nhân))?\s+(?:của|với|từ)\s+(?!nhóm\b)(.+?)[.?!]*$/iu);
  if (larkDirect) return { kind: 'lark_read_direct', count: Number(larkDirect[1] || 20), person: larkDirect[2].trim() };
  const larkRead = text.match(/^(?:hãy\s+)?đọc\s+(?:(\d{1,2})\s+)?tin(?:\s+nhắn)?\s+(?:gần nhất\s+)?(?:trong|của|ở)\s+nhóm\s+(.+?)[.?!]*$/iu);
  if (larkRead) return { kind: 'lark_read_group', count: Number(larkRead[1] || 20), group: larkRead[2].trim() };
  const lookup = text.match(/^(?:tìm|tra|search)\s+(?:contact|liên hệ|nhân viên|đồng nghiệp)?\s*(.+)$/iu);
  if (lookup && lookup[1].trim().length >= 2 &&
      !/(?:tài liệu|document|doc|wiki|từ khoá|từ khóa|keyword)/iu.test(lookup[1])) {
    return { kind: 'find_contact', query: lookup[1].trim() };
  }
  const who = text.match(/^(.{2,60}?)\s+(?:là ai|làm (?:việc )?ở đâu|làm gì|thuộc (?:team|nhóm|phòng ban) nào)(?:\s+(?:vậy|nhỉ|thế|ạ))?[?？.!]*$/iu)
    || text.match(/^(?:ai là|who is)\s+(.{2,60}?)[?？.!]*$/iu);
  if (who) return { kind: 'who_is_contact', query: who[1].trim() };
  const documentVersion = text.match(/^(?:tài liệu\s+)?(?:nói về\s+)?(?:tính năng\s+)?(.{2,60}?)\s+(?:là\s+)?(?:ở|thuộc|trong)\s+phiên bản nào(?:\s+.*)?[?？.!]*$/iu);
  if (documentVersion && /tài liệu|document|doc|wiki/iu.test(text)) {
    return { kind: 'group_document', mode: 'version',
      query: documentVersion[1].trim().replace(/^(?:tính năng|feature)\s+/iu, '') };
  }
  const sharedUrl = text.match(/https:\/\/[^\s<>"')]+/iu)?.[0];
  const summaryFirst = text.match(/^(?:hãy\s+)?(?:tóm tắt|tổng hợp|summari[sz]e)\s+(?:và|rồi|sau đó)\s+(?:gửi|gởi|send)\s+(?:tài liệu|doc|wiki)(?:\s+này)?\s+(?:cho|tới|đến|to)\s+(.+?)(?:\s+giúp\s+(?:tôi|mình))?(?:\s+https:\/\/|$)/iu);
  if (summaryFirst) return { kind: 'summarize_send_document',
    recipient: summaryFirst[1].trim(), url: sharedUrl?.replace(/[.,;!?]+$/, '') || '' };
  const summarySend = text.match(/^(?:gửi|gởi|send|nhắn|chia sẻ)\s+(?:tin nhắn\s+)?(?:cho|tới|đến|to)\s+(.+?)\s+(?:tài liệu này|(?:tài liệu|doc|wiki)(?:\s+này)?)[,，]?\s*(?:hãy\s+)?(?:tóm tắt|tổng hợp|summari[sz]e)\s*(?:rồi|và|sau đó)\s*(?:gửi|gởi|send)/iu);
  if (summarySend) return { kind: 'summarize_send_document',
    recipient: summarySend[1].trim(), url: sharedUrl?.replace(/[.,;!?]+$/, '') || '' };
  if (/^(?:tài liệu này|đây là tài liệu|link tài liệu)\s+https:\/\//iu.test(text) && sharedUrl) {
    return { kind: 'shared_document', url: sharedUrl.replace(/[.,;!?]+$/, '') };
  }
  const document = text.match(/^(?:gửi|gởi|send|chia sẻ)\s+(?:tài liệu|document|doc)\s+(.+?)\s+(?:cho|tới|đến|to)\s+(.+?)[.!?]?$/iu);
  if (document) return { kind: 'send_document', title: document[1].trim(),
    recipient: document[2].trim().replace(/\s*[.!?]$/, '') };
  const message = text.match(/^(?:gửi|gởi|send|nhắn)\s+(?:tin nhắn|tin|message)\s+(?:cho|tới|đến|to)\s+(.+?)(?:\s+(?:giúp\s+(?:tôi|mình)|hộ\s+(?:tôi|mình)))?(?:\s*(?:[,，:：]\s*(?:nội dung\s*(?:là|:|：)\s*)?|\s+(?:nội dung\s+)?là\s+)(.+))?$/iu);
  if (message) return { kind: 'send_message', recipient: message[1].trim(),
    body: message[2]?.trim() || '' };
  // "gửi tin vào nhóm X, vào chat thread Y <nội dung>": phần sau "thread" gồm tên thread rồi nội dung.
  const groupPost = text.match(/^(?:gửi|gởi|send|nhắn)\s+(?:tin nhắn\s+|tin\s+)?(?:vào|tới|đến|to|in)\s+nhóm\s+(.+?)[,，]?\s+(?:vào\s+)?(?:chat\s+)?thread\s+(.+?)$/iu);
  if (groupPost) return { kind: 'group_post', group: groupPost[1].trim(), threadAndBody: groupPost[2].trim() };
  const simpleMessage = text.match(/^(?:gửi|gởi|send|nhắn)\s+(.+?)\s+(?:cho|tới|đến|to)\s+(.+?)[.!?]*$/iu);
  if (simpleMessage && !/^(?:tài liệu|document|doc|wiki)\b/iu.test(simpleMessage[1])) {
    return { kind: 'send_message', recipient: simpleMessage[2].trim(),
      body: simpleMessage[1].trim() };
  }
  const groupDocument = text.match(/^(?:(?:hãy|giúp mình|giúp tôi)\s+)?(tóm tắt|tổng hợp|tìm|tra|search|kiếm|tài liệu nào|document nào|doc nào)\s+(?:(?:trong|ở)\s+)?(?:tài liệu|document|doc|wiki|về|chứa|có|từ khóa|từ khoá|keyword|nội dung)?\s*(.+?)\s*[?？.!]*$/iu);
  // "tóm tắt nhóm này chat gì" là tóm tắt hội thoại, không phải tìm tài liệu.
  const chatSummary = /\b(?:nhóm|group|chat|đoạn chat|cuộc trò chuyện|hội thoại|thread|tin nhắn)\b/iu.test(text) &&
    !/\b(?:tài liệu|document|doc|wiki|docx)\b/iu.test(text);
  // Câu hỏi về chat/tin nhắn với một người (xưng hô, nội dung...): Lark Culi đọc tin rồi trả lời.
  // \b không nhận dạng chữ có dấu, nên dùng lookaround theo Unicode.
  const larkQuestion = /(?<!\p{L})(?:xưng hô|xung ho|tin nhắn|tin riêng|chat riêng|đoạn chat|nói chuyện|nói gì|bàn gì|cách gọi)(?!\p{L})/iu.test(text) &&
    !/(?<!\p{L})(?:bug|lỗi|code|repo|feature|tính năng|fix|nhóm)(?!\p{L})/iu.test(text);
  const larkPerson = text.match(/(?<!\p{L})(?:với|và|của|cho)\s+(?!(?:tôi|mình|bạn|em|anh|chị|tao)(?!\p{L}))(\p{L}{2,30})/iu)?.[1];
  if (larkQuestion && larkPerson) return { kind: 'lark_question', person: larkPerson, question: text };
  // Việc hành chính (điền form/biểu đánh giá do leader gửi): không phải bug, không cần code hay reviewer.
  const formWords = /(?<!\p{L})(?:form|biểu|bieu|đánh giá|danh gia|đánh gía|đánh giá hiệu suất|kpi|mục tiêu|tự đánh giá)(?!\p{L})/iu;
  const fillWords = /(?<!\p{L})(?:điền|dien|điền lại|điền vào)(?!\p{L})/iu;
  if (formWords.test(text) && fillWords.test(text) &&
      !/(?<!\p{L})(?:bug|lỗi|loi|crash|code|repo|feature|tính năng)(?!\p{L})/iu.test(text)) {
    return { kind: 'form_task', request: text };
  }
  const codeTask = text.match(/^(?:hãy\s+)?(?:sửa code|sửa lỗi|fix|implement|làm tính năng|code)\s+(?:trong\s+|repo\s+)?([\w.-]+)\s*[:：]\s*(.+)$/iu);
  if (codeTask) return { kind: 'code_task', repo: codeTask[1], task: codeTask[2].trim() };
  const payslip = text.match(/^(?:hãy\s+)?(?:kiểm tra|xem|xác nhận|check)\s+(?:bản lương|hình|ảnh|ảnh chụp)\s+(?:của\s+|từ\s+)?(.+?)(?:\s+gửi(?:\s+.*)?)?[.!?]*$/iu);
  if (payslip) return { kind: 'payslip_check', person: payslip[1].trim() };
  const pushBranch = text.match(/^(?:đẩy|push)\s+nhánh\s+([\w./-]+)$/iu);
  if (pushBranch) return { kind: 'push_branch', branch: pushBranch[1] };
  if (/^(?:hãy\s+)?(?:báo cáo|tổng kết|tóm tắt|tổng hợp)\s+(?:lại\s+)?(?:việc\s+|công việc\s+|những gì\s+|các việc\s+)?(?:đã làm\s+|đã xử lý\s+)?(?:tuần|tuan|7 ngày)\b/iu.test(text)) {
    return { kind: 'weekly_summary' };
  }
  if (chatSummary && /\b(?:tóm tắt|tổng hợp|summari[sz]e|chat gì|nói gì|bàn gì|đã nói|nội dung)\b/iu.test(text)) {
    return { kind: 'chat_summary' };
  }
  if (groupDocument && !chatSummary && groupDocument[2].trim().length >= 2) {
    return { kind: 'group_document', mode: /^(?:tóm tắt|tổng hợp)$/iu.test(groupDocument[1]) ? 'summary' : 'search',
      query: groupDocument[2].trim().replace(/^(?:(?:có|chứa|về|từ khóa|từ khoá|keyword|nội dung)\s+)+/iu, '')
        .replace(/\s+(?:nằm|có|được nhắc).*?(?:tài liệu|document|doc)(?:\s+nào)?$/iu, '')
        .replace(/\s*[?？.!]$/, '') };
  }
  return null;
}

// Số lựa chọn ở cuối câu trả lời ngắn: "1", "chọn 2", "cái số 1", "@Assistant 1".
export function choiceNumber(input) {
  const text = String(input || '').trim();
  if (!text || text.length > 80) return -1;
  const match = text.match(/(?:^|\s)(?:chọn\s*|cái\s+số\s*|số\s*)?(\d{1,2})$/iu);
  return match ? Number(match[1]) : -1;
}

export function numberedChoice(input, count) {
  const number = choiceNumber(input);
  return number >= 1 && number <= count ? number - 1 : -1;
}

export function contactListText(people, { recentOnly = false, allowSendHint = true } = {}) {
  if (!people.length) return 'Chưa tìm thấy người liên hệ nào. Bạn có thể nhắn “tìm Quốc” sau khi cấp quyền tìm danh bạ.';
  const heading = recentOnly
    ? 'Mình chỉ xem được những người đã chat gần đây; chưa xác minh đây là toàn bộ danh bạ công ty:'
    : 'Một số người phù hợp trong danh bạ (tối đa 20 người):';
  return `${heading}\n${people.map((person, index) =>
    `${index + 1}. ${person.name}${person.department ? ` · ${person.department}` : ''}${person.email ? ` · ${person.email}` : ''}`)
    .join('\n')}${allowSendHint ? '\n\nBạn có thể yêu cầu “gửi tin nhắn cho Tên: nội dung” hoặc “gửi tài liệu 2.10.9 cho Tên”.' : ''}`;
}

export function contactAnswerText(people, query, { includeChatHint = true } = {}) {
  if (!people.length) return `Mình chưa tìm thấy “${query}” trong contact Lark mà tài khoản này được xem. Thử tên đầy đủ hoặc email công ty nhé.`;
  if (people.length > 1) return `Có ${people.length} contact khớp “${query}”. Bạn muốn hỏi người nào?\n${people.map((person, index) =>
    `${index + 1}. ${person.name}${person.department ? ` · ${person.department}` : ''}${person.email ? ` · ${person.email}` : ''}`).join('\n')}`;
  const person = people[0];
  return `Theo contact Lark, ${person.name}${person.department ? ` thuộc ${person.department}` : ''}${person.email ? `; email công việc: ${person.email}` : ''}.${includeChatHint && person.hasChatted ? ' Chủ tài khoản đã có chat riêng với người này trên Lark.' : ''} Danh bạ chưa đủ để kết luận vai trò cụ thể hoặc cách làm việc của người này.`;
}

// Tin không phải lệnh chỉ được coi là câu trả lời cho bước đang chờ nếu giống câu trả lời đó.
// Tin khác (ví dụ câu hỏi về bug trong cùng chat) phải hủy bước chờ và được xử lý bình thường.
export function answersPendingStep(step, input) {
  const text = String(input || '').trim();
  if (step === 'person' || step === 'document') return text.length <= 12 || choiceNumber(text) > 0;
  if (['confirm_post', 'confirm_push', 'confirm_reply_person'].includes(step)) return text.length <= 12;
  if (step === 'read_more_direct') return text.length <= 30;
  if (step === 'content') return text.length <= 12 || /^(?:nội dung|gửi|gởi)\s*:/iu.test(text);
  return false;
}
