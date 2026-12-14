import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const label = 'dev.quoc67k1.agenthub';
const domain = `gui/${process.getuid()}`;
const plist = path.join(os.homedir(), 'Library/LaunchAgents', `${label}.plist`);
const logs = path.join(os.tmpdir(), 'agent-hub-service-logs');
const action = process.argv[2] || 'status';
const xml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[character]);
const launchctl = args => spawnSync('launchctl', args, { encoding: 'utf8' });

if (process.platform !== 'darwin') throw new Error('LaunchAgent chỉ hỗ trợ macOS');
if (action === 'status') {
  const result = launchctl(['print', `${domain}/${label}`]);
  console.log(result.status === 0 ? 'Agent Hub service đang chạy' :
    'Agent Hub service chưa được cài hoặc chưa chạy');
} else if (action === 'uninstall') {
  launchctl(['bootout', domain, plist]);
  await fs.rm(plist, { force: true });
  console.log('Đã gỡ Agent Hub LaunchAgent');
} else if (action === 'install') {
  await fs.access(path.join(here, 'web/dist/index.html'));
  await fs.mkdir(path.dirname(plist), { recursive: true });
  await fs.mkdir(logs, { recursive: true, mode: 0o700 });
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(path.join(here, 'start_local.mjs'))}</string></array>
<key>WorkingDirectory</key><string>${xml(path.dirname(here))}</string>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(process.env.PATH || '')}</string></dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>10</integer>
<key>StandardOutPath</key><string>${xml(path.join(logs, 'stdout.log'))}</string>
<key>StandardErrorPath</key><string>${xml(path.join(logs, 'stderr.log'))}</string>
</dict></plist>`;
  await fs.writeFile(plist, content, { mode: 0o600 });
  launchctl(['bootout', domain, plist]);
  const result = launchctl(['bootstrap', domain, plist]);
  if (result.status !== 0) throw new Error(`Không cài được LaunchAgent: ${result.stderr.trim()}`);
  console.log(`Đã cài ${label}; Agent Hub sẽ chạy khi tài khoản macOS đăng nhập.`);
} else throw new Error('Dùng: node agent_hub/host_service.mjs install|status|uninstall');
