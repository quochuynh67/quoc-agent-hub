function words(value) {
  return new Set(String(value || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length >= 4));
}

export function relatedIssues(message, issues) {
  const text = String(message.text || '');
  const refs = new Set([...text.matchAll(/(?:^|\s|\()#(\d{1,7})\b/g)]
    .map(match => Number(match[1])));
  const messageWords = words(text);
  const matches = [];
  for (const issue of issues) {
    let reason;
    if (refs.has(issue.number)) reason = 'Số issue được nhắc trực tiếp';
    else {
      const titleWords = words(issue.title);
      const overlap = [...titleWords].filter(word => messageWords.has(word));
      if (overlap.length >= 2) reason = `Trùng từ khóa: ${overlap.slice(0, 3).join(', ')}`;
    }
    if (reason) matches.push({ source: issue.source || 'github', repo: issue.repo, number: issue.number,
      title: issue.title, url: issue.url, reason });
  }
  return matches.slice(0, 3);
}
