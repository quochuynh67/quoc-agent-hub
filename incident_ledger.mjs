export function incidentKey(value) {
  const source = String(value?.source || '');
  const messageId = String(value?.messageId || value?.id || '');
  return source && messageId ? `${source}:${messageId}` : null;
}

export function incidentStateForJob(job) {
  if (job.status === 'interrupted') return 'needs_attention';
  if (job.status === 'failed') return 'needs_attention';
  if (job.status === 'queued' || job.status === 'running') return 'investigating';
  if (['sent', 'already_replied'].includes(job.reply?.status)) return 'replied';
  if (job.reply?.status === 'watching') return 'watching';
  if (job.reply?.status === 'review_blocked') return 'needs_attention';
  return job.status === 'completed' ? 'review_ready' : 'received';
}

export function updateIncident(previous, input, now = new Date().toISOString()) {
  const key = incidentKey(input);
  if (!key) return null;
  return {
    key, source: input.source, messageId: input.messageId || input.id,
    targetId: input.targetId || previous?.targetId || null,
    threadId: input.threadId || previous?.threadId || null,
    targetName: input.targetName || previous?.targetName || null,
    author: input.author || previous?.author || null,
    summary: String(input.text || previous?.summary || '').slice(0, 180),
    receivedAt: previous?.receivedAt || now,
    updatedAt: now,
    state: input.state || previous?.state || 'received',
    jobId: input.jobId || previous?.jobId || null,
    reason: input.reason || null,
  };
}
