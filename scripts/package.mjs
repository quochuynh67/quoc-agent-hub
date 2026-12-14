// Đóng gói Agent Hub thành một file zip để chạy trên Windows (hoặc máy khác).
// Chỉ đưa vào mã chạy được và giao diện đã build. Không đưa data/, config.local.json,
// token, log, ảnh QR hay thư mục node_modules.
// Cách dùng (macOS/Linux): node scripts/package.mjs
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist-package');
const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-hub-pkg-'));
const target = path.join(stage, 'agent-hub');

const isRuntimeModule = name => name.endsWith('.mjs') && !name.endsWith('.test.mjs');
const copyFile = async (from, to) => {
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.copyFile(from, to);
};

await fs.access(path.join(root, 'web/dist/index.html')).catch(() => {
  throw new Error('Chưa có web/dist. Chạy: cd web && npm run build');
});

for (const name of await fs.readdir(root)) {
  if (isRuntimeModule(name)) await copyFile(path.join(root, name), path.join(target, name));
}
for (const name of await fs.readdir(path.join(root, 'connectors'))) {
  if (isRuntimeModule(name)) await copyFile(path.join(root, 'connectors', name), path.join(target, 'connectors', name));
}
for (const name of ['config.example.json', 'README.md', 'CLAUDE.md', 'AGENTS.md']) {
  await copyFile(path.join(root, name), path.join(target, name));
}
for (const name of await fs.readdir(path.join(root, 'web/dist'), { recursive: true })) {
  const from = path.join(root, 'web/dist', name);
  if ((await fs.stat(from)).isFile()) await copyFile(from, path.join(target, 'web/dist', name));
}
for (const name of await fs.readdir(path.join(root, 'windows'))) {
  await copyFile(path.join(root, 'windows', name), path.join(target, 'windows', name));
}
await fs.mkdir(path.join(target, 'data/local'), { recursive: true });

await fs.mkdir(outDir, { recursive: true });
const zip = path.join(outDir, 'agent-hub-windows.zip');
await fs.rm(zip, { force: true });
execFileSync('zip', ['-r', '-q', zip, 'agent-hub'], { cwd: stage });
await fs.rm(stage, { recursive: true, force: true });
console.log(`Đã tạo ${zip}`);
