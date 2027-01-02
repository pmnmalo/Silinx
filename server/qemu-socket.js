// Silinx - a bench device's QEMU for the page (#9773, docs/SPECIFICATION.md "An ESP32 in QEMU"): the page's bench runs in its
// browser, so the QEMU of one of its devices, which this server runs (server/qemu-run.js, its checks: a trusted project, the
// project's or the user's image, its own arguments), is joined to it by a WebSocket at /api/qemu, one for each device. Its
// UART's bytes are the binary frames, both ways; the rest is JSON texts:
//   the page's: first { project, machine, flash }; then { flow: on } and { hold: on } (core/bench-realtime.js's channel), and
//     { took: n }, the bytes its bench has taken;
//   the server's: { type: 'ready', version, old } or { type: 'failed', error }; { type: 'unread', bytes } (sent to a program that
//     does not read them, lost); { type: 'end', why }.
// Its QEMU ends with the socket, however that ends. The API's token and this server's own page only: never the relay's key,
// nor the pages of its origins (server/collab-relay.js).
import { WebSocketServer } from 'ws';
import { startQemu } from './qemu-run.js';
import { QEMU_PATH, QEMU_PROTOCOL } from '../core/qemu-wire.js';

// (the bytes sent to the page that its bench has not taken yet, at most: from there its QEMU's UART waits)
const WINDOW = 1 << 15;
// (a page's frame, at most: what its bench writes in one of its windows; the first message's time; between two pings)
const FRAME = 1 << 16, FIRST_MS = 10000, PING_MS = 30000;

const tokenOf = req => String(req.headers['sec-websocket-protocol'] || '').split(',').map(s => s.trim()).find(s => s.startsWith('token.'))?.slice(6) || null;
const refuse = (socket, status) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };

/**
 * The QEMUs of the pages of an HTTP server: `allowed(req)` says why an upgrade is refused (null: accepted), `tokenOk(token)`
 * whether it is this server's user's. Returns { upgrade(req, socket, head): true when the request is its own, close() }.
 */
export function qemuSockets({ allowed = () => null, tokenOk = () => true, firstMs = FIRST_MS, start = startQemu } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: FRAME, perMessageDeflate: false, handleProtocols: ps => (ps.has(QEMU_PROTOCOL) ? QEMU_PROTOCOL : false) });
  const beat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); }
  }, PING_MS);
  beat.unref?.();
  return {
    upgrade(req, socket, head) {
      let pathname = '';
      try { pathname = new URL(req.url, 'http://silinx').pathname; } catch { /* a bad address */ }
      if (pathname !== QEMU_PATH) return false;
      if (allowed(req) || !tokenOk(tokenOf(req))) refuse(socket, '403 Forbidden');
      else wss.handleUpgrade(req, socket, head, ws => serve(ws, { firstMs, start }));
      return true;
    },
    close() { clearInterval(beat); for (const ws of wss.clients) ws.terminate(); wss.close(); },
  };
}

// one device's: its first message, its QEMU, then what crosses
function serve(ws, { firstMs, start }) {
  let run = null, asked = false, wanted = true, sent = 0;
  const left = new AbortController();   // (the page gone while its QEMU starts)
  const say = m => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
  const bad = why => { ws.close(1008, why); };
  const late = setTimeout(() => { if (!asked) bad('no device named'); }, firstMs);
  // (its UART read only while its bench wants it and has taken what it was sent)
  const flow = () => run?.flow(wanted && sent < WINDOW);
  const begin = async ({ project, machine, flash }) => {
    try {
      const q = await start({ project, machine, files: { flash }, signal: left.signal, onBytes(b) { ws.send(b); sent += b.length; flow(); } });
      // (the page gone while it started)
      if (ws.readyState !== ws.OPEN) { await q.stop(); return; }
      run = q;
      // (before its first byte: startQemu reads none in the turn it gives its handle in)
      say({ type: 'ready', version: q.version, old: q.old });
      flow();
      const { why, asked: stopped } = await q.ended;
      if (!stopped) { say({ type: 'end', why }); ws.close(1000); }
    } catch (e) { say({ type: 'failed', error: e.message }); ws.close(1000); }
  };
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => { /* (its close follows) */ });
  ws.on('close', () => { clearTimeout(late); left.abort(); run?.stop(); });
  ws.on('message', (data, binary) => {
    if (binary) {
      if (!run) bad('bytes before its QEMU runs');
      else if (!run.write(data)) say({ type: 'unread', bytes: data.length });
      return;
    }
    let m = null;
    try { m = JSON.parse(data); } catch { /* no message */ }
    if (!m || typeof m !== 'object') { bad('not a message'); return; }
    if (!asked) {
      asked = true;
      if (![m.project, m.machine, m.flash].every(x => typeof x === 'string' && x)) { bad('no device named'); return; }
      begin(m);
      return;
    }
    if (typeof m.flow === 'boolean') { wanted = m.flow; flow(); }
    if (Number.isInteger(m.took) && m.took > 0) { sent = Math.max(0, sent - m.took); flow(); }
    if (typeof m.hold === 'boolean') (m.hold ? run?.pause() : run?.resume())?.catch(() => { /* (gone: said by its end) */ });
  });
}
