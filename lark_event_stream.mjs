import { spawn } from 'node:child_process';

export function startLarkEventStream({ command = 'lark-cli', profile, onEvent,
  onStatus = () => {}, retryMs = 5 * 60_000, spawnProcess = spawn }) {
  let stopped = false;
  let child;
  let retryTimer;
  let ready = false;
  const args = [...(profile ? ['--profile', profile] : []), 'event', 'consume',
    'im.message.receive_v1', '--as', 'bot'];

  function launch() {
    if (stopped) return;
    ready = false;
    let stdout = '';
    let stderr = '';
    child = spawnProcess(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      stdout += chunk;
      let index;
      while ((index = stdout.indexOf('\n')) >= 0) {
        const line = stdout.slice(0, index).trim();
        stdout = stdout.slice(index + 1);
        if (!line || !ready) continue;
        try { Promise.resolve(onEvent(JSON.parse(line))).catch(error =>
          onStatus({ connected: true, error: String(error.message || error) })); }
        catch { /* Malformed event line is ignored. */ }
      }
      if (stdout.length > 1_000_000) stdout = '';
    });
    child.stderr.on('data', chunk => {
      stderr = (stderr + chunk).slice(-4000);
      if (!ready && stderr.includes('[event] ready event_key=im.message.receive_v1')) {
        ready = true;
        onStatus({ connected: true, error: null });
      }
    });
    child.on('error', error => {
      onStatus({ connected: false, error: String(error.message || error) });
    });
    child.on('close', code => {
      child = null;
      if (stopped) return;
      let detail = stderr.trim().split('\n').at(-1) || `Lark event stream exited (${code})`;
      const envelope = stderr.match(/\{[\s\S]*\}\s*$/);
      if (envelope) {
        try { detail = JSON.parse(envelope[0]).error?.message || detail; }
        catch { /* Keep the last diagnostic line. */ }
      }
      onStatus({ connected: false, error: detail.slice(0, 300) });
      retryTimer = setTimeout(launch, retryMs);
      retryTimer.unref?.();
    });
  }
  launch();
  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    child?.stdin.end();
  };
}
