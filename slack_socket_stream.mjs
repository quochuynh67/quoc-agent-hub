// Slack Socket Mode keeps a local host connected without a public webhook.
export function startSlackSocketStream({ appToken, onEvent, onStatus = () => {},
  fetchImpl = fetch, WebSocketImpl = WebSocket, retryMs = 5000 }) {
  if (!appToken) throw new Error('Slack app-level token is missing');
  let stopped = false;
  let socket;
  let timer;
  let failures = 0;

  async function connect() {
    if (stopped) return;
    try {
      const response = await fetchImpl('https://slack.com/api/apps.connections.open', {
        method: 'POST', headers: { Authorization: `Bearer ${appToken}`,
          'Content-Type': 'application/x-www-form-urlencoded' },
      });
      const opened = await response.json();
      if (!response.ok || !opened.ok || !/^wss:\/\//.test(opened.url || '')) {
        throw new Error(opened.error || `Slack connection failed (${response.status})`);
      }
      socket = new WebSocketImpl(opened.url);
      socket.onopen = () => { failures = 0; onStatus({ connected: true, error: null }); };
      socket.onmessage = event => {
        let envelope;
        try { envelope = JSON.parse(String(event.data)); } catch { return; }
        if (envelope.envelope_id) {
          socket.send(JSON.stringify({ envelope_id: envelope.envelope_id }));
        }
        if (envelope.type === 'events_api' && envelope.payload?.type === 'event_callback') {
          Promise.resolve().then(() => onEvent(envelope.payload.event, envelope.payload))
            .catch(error => onStatus({ connected: true,
              error: String(error.message || error).slice(0, 300) }));
        }
        if (envelope.type === 'disconnect') socket.close();
      };
      socket.onerror = () => { /* close schedules reconnection */ };
      socket.onclose = () => {
        socket = null;
        if (stopped) return;
        onStatus({ connected: false, error: 'Slack Socket Mode disconnected' });
        schedule();
      };
    } catch (error) {
      onStatus({ connected: false, error: String(error.message || error).slice(0, 300) });
      schedule();
    }
  }

  function schedule() {
    if (stopped) return;
    const delay = Math.min(5 * 60_000, retryMs * 2 ** Math.min(failures++, 6));
    timer = setTimeout(connect, delay);
    timer.unref?.();
  }
  void connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    socket?.close();
  };
}
