// Mức cảnh báo cho việc trực ca 24/7 (chấm đỏ/vàng).
// red = mục bắt buộc đang thiếu; yellow = cảnh báo hoặc thiếu mục không bắt buộc.
// ready / optional không hiện chấm.
export function severityOf(item) {
  if (!item || item.status === 'ready' || item.status === 'optional') return null;
  if (item.required === true && item.status === 'missing') return 'red';
  return 'yellow';
}

export function requirementSeverity(rows = []) {
  const map = {};
  for (const item of rows) {
    const level = severityOf(item);
    if (!level || !item.target) continue;
    if (map[item.target] !== 'red') map[item.target] = level;
  }
  return map;
}
