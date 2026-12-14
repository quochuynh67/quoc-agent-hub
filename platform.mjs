import fs from 'node:fs';
import path from 'node:path';

// Windows installs most AI/Lark CLIs through npm as `.cmd` shims. Node's spawn() cannot run a
// `.cmd` file without a shell, and a shell would mangle prompts. For a shim we read the script
// it wraps and run that script with Node directly, so arguments are passed as an array.
const cache = new Map();

export function resolveCommand(command, {
  platform = process.platform,
  pathEnv = process.env.PATH || '',
  nodePath = process.execPath,
  exists = file => fs.existsSync(file),
  readText = file => fs.readFileSync(file, 'utf8'),
} = {}) {
  if (platform !== 'win32') return { command, prefix: [] };
  const p = path.win32;
  if (/[\\/]/.test(command) || p.extname(command)) return { command, prefix: [] };
  const key = `${command}|${pathEnv}`;
  if (cache.has(key)) return cache.get(key);
  let result = null;
  for (const dir of pathEnv.split(p.delimiter).filter(Boolean)) {
    const exe = p.join(dir, `${command}.exe`);
    if (exists(exe)) { result = { command: exe, prefix: [] }; break; }
    const shim = p.join(dir, `${command}.cmd`);
    if (exists(shim)) {
      const match = readText(shim).match(/"%dp0%\\?([^"]+?\.(?:c|m)?js)"/i);
      if (!match) throw new Error(`Không hiểu cách chạy ${command}.cmd trên Windows`);
      result = { command: nodePath, prefix: [p.join(dir, ...match[1].split('\\'))] };
      break;
    }
  }
  result ??= { command, prefix: [] };
  cache.set(key, result);
  return result;
}
