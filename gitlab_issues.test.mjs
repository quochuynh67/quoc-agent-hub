import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchGitlabIssues, fetchGitlabIssue, gitlabProjectApi } from './gitlab_issues.mjs';

const repo = { name: 'frontend', remoteHost: 'git.example.com',
  remoteKey: 'git.example.com/team/frontend' };

test('GitLab issue API is restricted to the configured host and project', () => {
  assert.equal(gitlabProjectApi(repo, 'git.example.com'),
    'https://git.example.com/api/v4/projects/team%2Ffrontend');
  assert.equal(gitlabProjectApi(repo, 'other.example.com'), null);
});

test('lists only open bug issues and normalizes GitLab IID', async () => {
  const calls = [];
  const result = await fetchGitlabIssues([repo], { host: 'git.example.com',
    token: 'test-token', fetchImpl: async (url, options) => {
      calls.push({ url: String(url), token: options.headers['PRIVATE-TOKEN'] });
      return { ok: true, json: async () => [
        { iid: 12, title: 'Crash on submit', labels: ['bug'],
          web_url: 'https://git.example.com/team/frontend/-/issues/12',
          updated_at: '2026-12-07T00:00:00Z' },
        { iid: 13, title: 'New color', labels: ['design'],
          web_url: 'https://git.example.com/team/frontend/-/issues/13' },
      ] };
    } });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].number, 12);
  assert.equal(result.items[0].source, 'gitlab');
  assert.match(calls[0].url, /state=opened/);
  assert.equal(calls[0].token, 'test-token');
});

test('single issue fetch refuses a different IID or missing bug label', async () => {
  await assert.rejects(fetchGitlabIssue(repo, 12, { host: 'git.example.com',
    token: 'test', fetchImpl: async () => ({ ok: true, json: async () =>
      ({ iid: 13, title: 'Other', labels: ['bug'], web_url: 'https://git.example.com/x' }) }) }),
  /not labeled/);
});
