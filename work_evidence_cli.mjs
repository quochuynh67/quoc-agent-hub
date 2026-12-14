import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCommand } from './platform.mjs';

const generic = new Set(['bug', 'bugs', 'lỗi', 'issue', 'meegle', 'lark', 'doc',
  'document', 'tài', 'liệu', 'giải', 'thích', 'dự', 'án', 'này', 'trong', 'đang',
  'hãy', 'xem', 'giúp', 'vấn', 'đề', 'của', 'cho', 'tôi', 'the', 'this', 'that',
  'what', 'with', 'from', 'please', 'about', 'need', 'help']);

export function searchTerm(query) {
  const quoted = String(query).match(/["“]([^"”]{4,80})["”]/)?.[1];
  if (quoted) return quoted.trim();
  return (String(query).match(/[\p{L}\p{N}][\p{L}\p{N}_-]{3,}/gu) || [])
    .find(word => !generic.has(word.toLowerCase()) && !/^https?$/i.test(word)) || '';
}

export function meegleMql(project, term, type = 'Bugs') {
  if (!['Bugs', 'Story'].includes(type) ||
      !/^[\p{L}\p{N} _-]{1,80}$/u.test(project)) throw new Error('Invalid Meegle project');
  const field = type === 'Story' ? 'Feature Name' : 'Issue Name';
  const escaped = String(term).slice(0, 80).replace(/[\\%_']/g, character => `\\${character}`);
  return `SELECT \`Work item id\`, \`${field}\` FROM \`${project}\`.\`${type}\` WHERE \`${field}\` LIKE '%${escaped}%' LIMIT 5`;
}

export async function execute(command, args, timeout = 20_000) {
  return new Promise((resolve, reject) => {
    const target = resolveCommand(command);
    const child = spawn(target.command, [...target.prefix, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), timeout);
    child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-500_000); });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-3000); });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error((stderr || stdout || `Exit ${code}`).slice(-1000)));
    });
  });
}

export async function meegleEvidence(query, projects, run = execute) {
  const term = searchTerm(query);
  if (!term) return { source: 'Meegle', note: 'No specific search term in request', matches: [] };
  const type = /feature|tính năng|story|yêu cầu|requirement/i.test(query) ? 'Story' : 'Bugs';
  const matches = [];
  const errors = [];
  for (const project of projects.slice(0, 3)) {
    try {
      const mql = meegleMql(project.name, term, type);
      const raw = JSON.parse(await run('meegle', ['workitem', 'query',
        '--project-key', project.key, '--mql', mql, '--format', 'json']));
      if (raw.error) throw new Error(raw.error.message || 'Meegle query failed');
      for (const row of Object.values(raw.data || {}).flat().slice(0, 5)) {
        const fields = Object.fromEntries((row.moql_field_list || []).map(field =>
          [field.key, field.value?.string_value ?? field.value?.long_value ?? null]));
        if (fields.work_item_id) matches.push({ project: project.name, type,
          id: fields.work_item_id, title: fields.name });
      }
    } catch (error) { errors.push(`${project.name}: ${String(error.message || error).slice(0, 180)}`); }
  }
  return { source: 'Meegle', term, matches: matches.slice(0, 10), errors };
}

export async function larkDocumentEvidence(query, url, profile, cacheFile,
  run = execute, now = Date.now()) {
  const cache = await fs.readFile(cacheFile, 'utf8').then(JSON.parse).catch(() => null);
  let content = cache?.url === url && now - cache.at < 60 * 60_000 ? cache.content : null;
  if (!content) {
    const raw = JSON.parse(await run('lark-cli', ['--profile', profile,
      'docs', '+fetch', '--doc', url, '--as', 'user', '--doc-format', 'markdown',
      '--format', 'json'], 30_000));
    if (raw.ok === false) throw new Error(raw.error?.message || 'Lark document unavailable');
    content = raw.data?.document?.content || '';
    if (!content) throw new Error('Lark document has no readable content');
    await fs.mkdir(path.dirname(cacheFile), { recursive: true, mode: 0o700 });
    await fs.writeFile(cacheFile, JSON.stringify({ url, at: now, content }), { mode: 0o600 });
  }
  const term = searchTerm(query).toLocaleLowerCase();
  const lines = content.split('\n');
  const hits = term ? lines.map((line, index) =>
    line.toLocaleLowerCase().includes(term) ? index : -1).filter(index => index >= 0) : [];
  const excerpts = hits.length ? hits.slice(0, 6).map(index =>
    lines.slice(Math.max(0, index - 2), index + 3).join('\n')) :
    [content.slice(0, 7000)];
  return { source: 'Lark document', url, term, excerpts,
    note: hits.length ? `${hits.length} matching lines` :
      'No exact keyword match; showing beginning of document' };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const [mode, query, option] = process.argv.slice(2);
    const result = mode === 'meegle'
      ? await meegleEvidence(query, JSON.parse(option || '[]'))
      : mode === 'lark-document'
        ? await larkDocumentEvidence(query, option, process.argv[5], process.argv[6])
        : null;
    if (!result) throw new Error('Unknown evidence source');
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(String(error.message || error).slice(0, 1000));
    process.exitCode = 1;
  }
}
