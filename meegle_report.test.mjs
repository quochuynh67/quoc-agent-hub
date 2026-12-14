import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeeklyReport, fetchGitCommits, fetchMywork, parseMeegleTime, weeklyDueKey } from './meegle_report.mjs';

const now = new Date('2026-10-22T10:00:00+07:00');
const done = [
  { finish_time: { finish_time: '2026-10-20 07:50' }, node_info: { node_name: 'Technical update' },
    work_item_info: { work_item_id: 1, work_item_name: 'Bug A', work_item_type_key: 'issue' } },
  { finish_time: { finish_time: '2026-10-19 09:40' }, node_info: { node_name: 'FE development' },
    work_item_info: { work_item_id: 2, work_item_name: 'Task B', work_item_type_key: 'story' } },
  { finish_time: { finish_time: '2026-09-01 09:40' }, node_info: { node_name: 'FE' },
    work_item_info: { work_item_id: 3, work_item_name: 'Cũ', work_item_type_key: 'issue' } },
];
const todo = [{ node_info: { node_name: 'FE update' },
  work_item_info: { work_item_id: 4, work_item_name: 'Đang làm', work_item_type_key: 'story' } }];

test('weekly report counts only finished items of the last seven days, split by bug and task', () => {
  const text = buildWeeklyReport({ done, todo, now });
  assert.match(text, /Đã hoàn tất: 2 việc \(Bug 1, Task 1\)/);
  assert.match(text, /#1 Bug A \[Bug\] · Technical update/);
  assert.doesNotMatch(text, /Cũ/);
  assert.match(text, /Đang mở: 1 việc/);
  assert.match(text, /FE update: 1/);
});

test('finish time is read as Vietnam time', () => {
  assert.equal(parseMeegleTime({ finish_time: { finish_time: '2026-10-20 07:50' } }).toISOString(),
    '2026-10-20T00:50:00.000Z');
});

test('fetchMywork pages through results with the session id', async () => {
  const calls = [];
  const run = async (_cmd, args) => {
    calls.push(args);
    const page = Number(args[args.indexOf('--page-num') + 1]);
    return JSON.stringify(page === 1
      ? { list: [done[0]], session_id: 's1', total: 2 }
      : { list: [done[1]], session_id: 's1', total: 2 });
  };
  const items = await fetchMywork('done', run);
  assert.equal(items.length, 2);
  assert.equal(calls[1][calls[1].indexOf('--session-id') + 1], 's1');
});

test('weekly report is due on Friday 17:00 Vietnam time, once per day', () => {
  assert.equal(weeklyDueKey(new Date('2026-12-11T11:00:00Z')), '2026-12-11');
  assert.equal(weeklyDueKey(new Date('2026-12-11T11:00:00Z'), { lastKey: '2026-12-11' }), null);
  assert.equal(weeklyDueKey(new Date('2026-12-11T08:00:00Z')), null);
  assert.equal(weeklyDueKey(new Date('2026-12-10T11:00:00Z')), null);
});

test('report points to the latest finished item when nothing finished this week', () => {
  const text = buildWeeklyReport({ done: [done[2], done[0]], todo: [], now: new Date('2026-12-10T17:00:00+07:00') });
  assert.match(text, /Đã hoàn tất: 0 việc/);
  assert.match(text, /Việc hoàn tất gần nhất/);
});

test('report lines link to the work item in Lark project space', () => {
  const item = { ...done[0], project_key: '6a0e78d921f611b908fe7c7b' };
  const text = buildWeeklyReport({ done: [item], todo: [], now, spaces: { '6a0e78d921f611b908fe7c7b': 'cswellytalk' } });
  assert.match(text, /\[#1 Bug A\]\(https:\/\/project\.larksuite\.com\/cswellytalk\/issue\/detail\/1\)/);
});

test('report header shows the date range as dd/mm/yyyy', () => {
  const text = buildWeeklyReport({ done: [], todo: [], now: new Date('2026-12-10T17:00:00+07:00') });
  assert.match(text, /^Báo cáo tuần của Quoc Huynh, từ 03\/12\/2026 -> 10\/12\/2026\./);
});

test('git section lists the owner commits and skips stash and merge lines', async () => {
  const run = async (cmd, args) => {
    if (args.includes('fetch')) return '';
    return '1a2b3c\t2026-12-09\tfix(upload): send webp\n4d5e6f\t2026-12-08\tWIP on main: abc\n7a8b9c\t2026-12-08\tMerge branch x\n';
  };
  const commits = await fetchGitCommits(['/x/cs-frontend'], ['quoc.huynh@stacktech.org'], run, new Date('2026-12-10T10:00:00Z'));
  assert.equal(commits.length, 1);
  const text = buildWeeklyReport({ done: [], todo: [], now: new Date('2026-12-10T10:00:00Z'), commits });
  assert.match(text, /Commit trong tuần \(GitLab\): 1\./);
  assert.match(text, /cs-frontend 1a2b3c 2026-12-09 fix\(upload\): send webp/);
  assert.match(text, /Merge request: chưa kết nối/);
});
