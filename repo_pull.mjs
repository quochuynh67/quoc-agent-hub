// Scheduling rules for pulling local repositories. Pulls stay fast-forward only
// (see refreshLocalRepo in gitlab_repos.mjs), so the scheduler never merges or rewrites history.
export const PULL_INTERVALS = [30, 60, 360, 1440];

export function normalizeAutoPull(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Cấu hình tự pull không hợp lệ');
  }
  const enabled = raw.enabled === true;
  const intervalMinutes = Number(raw.intervalMinutes ?? 60);
  if (!PULL_INTERVALS.includes(intervalMinutes)) {
    throw new Error('Chu kỳ tự pull phải là 30 phút, 1 giờ, 6 giờ hoặc 1 ngày');
  }
  return { enabled, intervalMinutes };
}

export function pullDue(config, lastRunAt, now = Date.now()) {
  if (!config?.enabled || !PULL_INTERVALS.includes(config.intervalMinutes)) return false;
  const last = lastRunAt ? Date.parse(lastRunAt) : NaN;
  return !Number.isFinite(last) || now - last >= config.intervalMinutes * 60_000;
}

export function countPullStatuses(results = []) {
  const counts = { updated: 0, up_to_date: 0, skipped: 0 };
  for (const item of results) {
    const status = item?.refresh?.status;
    if (status in counts) counts[status] += 1;
  }
  return counts;
}
