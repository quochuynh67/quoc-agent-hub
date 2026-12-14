import { looksLikeBug } from './work_intent.mjs';

export function bugSummary(message) {
  const lines = String(message.text || '').split(/\n+/).map(line => line.trim())
    .filter(line => line && !/^!\[Image\]|^\[Image\]|^@|^cc\s*:/i.test(line));
  const specific = lines.find(line => line.length >= 45) ||
    lines.find(line => line.length >= 12) || lines[0] || 'vấn đề vừa báo';
  return specific.slice(0, 220);
}

export function shouldAcknowledgeBug(message) {
  return message?.isBug === true || looksLikeBug(message?.text);
}

export function acknowledgementText(message) {
  const summary = bugSummary(message);
  if (/[\u3400-\u9fff]/u.test(summary)) {
    return `已收到问题：${summary}。我正在核对日志、相关工单和代码，会在本对话中更新已确认的结果。`;
  }
  return `Mình đã nhận báo cáo: “${summary}”. Mình đang đối chiếu log, Meegle và source code; sẽ cập nhật kết quả đã xác minh ngay trong thread này.`;
}

export function bugFallbackText(message, { imageCount = 0 } = {}) {
  const summary = bugSummary(message);
  if (/[\u3400-\u9fff]/u.test(summary)) {
    return `关于“${summary}”：目前已收到报告${imageCount ? `及 ${imageCount} 张截图` : ''}，但现有证据还不足以确认根因或声称已修复。请在 Meegle 创建 Bugs 工单，附上 cid、发生时间、路由配置与相关日志，并标记我；我会继续排查，确认是产品缺陷后着手修复。`;
  }
  return `Về báo cáo “${summary}”: mình đã nhận thông tin${imageCount ? ` và ${imageCount} ảnh` : ''}, nhưng chưa đủ bằng chứng để kết luận nguyên nhân hoặc nói đã sửa xong. Nếu chưa có ticket, vui lòng tạo Bugs trên Meegle, kèm cid, thời điểm, cấu hình và log liên quan rồi tag mình. Mình sẽ tiếp tục điều tra và chuẩn bị fix khi xác nhận được lỗi sản phẩm.`;
}

export function explicitCcPeople(message) {
  const cc = String(message.text || '').match(/\bcc\s*:\s*([^\n]+)/i)?.[1] || '';
  return (message.mentionedUsers || []).filter(person =>
    person.id !== message.authorId && person.id !== message.selfId &&
    person.name && (!cc || cc.includes(person.name))).filter((person, index, all) =>
      all.findIndex(other => other.id === person.id) === index).slice(0, 3);
}
