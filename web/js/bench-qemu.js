// The QEMU of a device of the page's bench (#9773, docs/SPECIFICATION.md "An ESP32 in QEMU"): run by the local server
// (server/qemu-socket.js, whose messages these are) and joined to the bench as a real board is (web/js/bench-real-ports.js),
// a socket in its serial port's place. The browser edition has none.
//
//   const q = await openQemu(await api.qemuSocket(), { project, machine, flash }, { onBytes, onEnd, onUnread, signal });
//   q.version; q.old; q.write(bytes); q.tell({ took: 12 }); q.close();
const LOST = 'the Silinx server closed its connection';

/** A QEMU started over `ws` (a WebSocket to the server's /api/qemu): onBytes(bytes) what its UART sends, onEnd(why) when it is
 *  gone, onUnread(n) bytes its program did not read, lost. Throws why it cannot run. `signal`: the run over, ended at once. */
export function openQemu(ws, { project, machine, flash }, { onBytes, onEnd, onUnread = () => {}, signal = null }) {
  let state = 'opening';
  ws.binaryType = 'arraybuffer';
  const send = m => { if (ws.readyState === 1) ws.send(m); };
  return new Promise((ok, fail) => {
    const over = why => {
      if (state === 'over') return;
      const was = state;
      state = 'over';
      ws.close();
      if (was === 'opening') fail(new Error(why)); else if (why !== null) onEnd(why);
    };
    const stop = () => over(state === 'opening' ? 'the run is over' : null);
    signal?.addEventListener('abort', stop, { once: true });
    ws.onopen = () => send(JSON.stringify({ project, machine, flash }));
    ws.onerror = () => { /* (its close follows) */ };
    ws.onclose = e => over(e?.reason || LOST);
    ws.onmessage = ({ data }) => {
      if (state === 'over') return;
      if (typeof data !== 'string') { onBytes(new Uint8Array(data)); return; }
      const m = JSON.parse(data);
      if (m.type === 'ready') { state = 'running'; ok({ version: m.version, old: m.old ?? null, write: send, tell: t => send(JSON.stringify(t)), close: stop }); }
      else if (m.type === 'failed') over(m.error);
      else if (m.type === 'end') over(m.why);
      else if (m.type === 'unread') onUnread(m.bytes);
    };
    if (signal?.aborted) stop();
  });
}
