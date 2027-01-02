// The relay of shared projects (#3180, #3181): WebSockets at /api/collab/share (the owner) and /api/collab/follow (a
// follower) of Silinx's own server, which run a project's room (core/collab-room.js, the owner's page's too in the
// browser edition, #3227) over them. It reads none of the room's messages (they are encrypted with the link's key,
// which it never sees) and reaches no project, no file, no route of the API: a shared link gives what the owner's page
// sends, nothing else. What it checks, its room's checks besides:
// - opening a room needs the server's token (the owner is this server's user), checked before the WebSocket is
//   accepted (in its subprotocols: `silinx-collab`, `token.<token>`); joining one needs its room id;
// - frames: RELAY_LIMITS, by role: each endpoint its own maximum, so a follower's frame larger than theirs closes its
//   connection (1009) before it is received whole, and only a token opens a socket that takes the owner's;
// - the connections waiting for their first message: RELAY_LIMITS.waiting at most, all together (#4736: one more refused),
//   and RELAY_LIMITS.perAddress of them from one address (#6924), so that one address cannot take every place (an
//   owner's or a host's, with its token, in a budget of their own, #8718);
// - a connection that no longer answers its pings: closed (an owner's room kept RELAY_LIMITS.grace for its resume,
//   #3835, then closed).
// Its meeting points (#4542, core/collab-meeting.js) at /api/collab/meet/host (a hosted room's owner's page: the
// server's token, as an owner's) and /api/collab/meet/peer (a follower), each with its topic (`?topic=`).
import { WebSocketServer } from 'ws';
import { SUBPROTOCOL } from '../core/collab-client.js';
import { collabRooms, fail, ROOM_LIMITS } from '../core/collab-room.js';
import { collabMeetings, MEET_LIMITS, TOPIC_RE } from '../core/collab-meeting.js';

const RELAY_PATH = '/api/collab';
export { SUBPROTOCOL };
// (grace: an owner's connection lost, its room kept that long for its resume, #3835)
// (waiting: the connections that have not sent their first message yet, all rooms and meeting points together, #4736;
// perAddress: those of one remote address, #6924)
export const RELAY_LIMITS = Object.freeze({ ownerFrame: 16 << 20, followerFrame: 64 << 10, ...ROOM_LIMITS, ping: 30_000, grace: 120_000, waiting: 256, perAddress: 16 });
/** What a connection is told when too many wait for their first message (#4736). */
export const BUSY = 'this relay has too many connections starting: try again';
// the token an owner's upgrade carries in its subprotocols (`token.<token>`), or null
const tokenOfUpgrade = req => String(req.headers['sec-websocket-protocol'] || '').split(',').map(s => s.trim()).find(s => s.startsWith('token.'))?.slice(6) || null;
/** A request's remote address, an IPv4-mapped IPv6 one as its IPv4 (#6924). */
export const remoteOf = req => String(req?.socket?.remoteAddress || '').replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
const ROLES = { [`${RELAY_PATH}/share`]: 'owner', [`${RELAY_PATH}/follow`]: 'follower', [`${RELAY_PATH}/meet/host`]: 'host', [`${RELAY_PATH}/meet/peer`]: 'peer' };

/**
 * The relay on an HTTP server: `allowed(req)` says why an upgrade is refused (null: accepted, the API's checks of
 * its host and origin); `tokenOk(token)`, whether a token opens a room; `elsewhere(req, socket, head)`, true for an upgrade
 * that is another endpoint's (server/qemu-socket.js), taken there. Returns { rooms (Map), close() }.
 */
export function attachRelay(server, { allowed = () => null, tokenOk = () => true, elsewhere = () => false, limits = RELAY_LIMITS } = {}) {
  const handleProtocols = ps => (ps.has(SUBPROTOCOL) ? SUBPROTOCOL : false);
  const servers = {
    owner: new WebSocketServer({ noServer: true, maxPayload: limits.ownerFrame, perMessageDeflate: false, handleProtocols }),
    follower: new WebSocketServer({ noServer: true, maxPayload: limits.followerFrame, perMessageDeflate: false, handleProtocols }),
  };
  const host = collabRooms({ limits });
  const { rooms, closeRoom } = host;
  const meetings = collabMeetings({ limits: { ...MEET_LIMITS, ...limits.meet } });
  servers.host = servers.owner;
  servers.peer = new WebSocketServer({ noServer: true, maxPayload: MEET_LIMITS.peerFrame + 64, perMessageDeflate: false, handleProtocols });

  server.on('upgrade', (req, socket, head) => {
    if (elsewhere(req, socket, head)) return;
    let pathname = '', topic = null;
    try { const u = new URL(req.url, 'http://relay'); pathname = u.pathname; topic = u.searchParams.get('topic'); } catch { /* a bad address */ }
    const role = Object.hasOwn(ROLES, pathname) ? ROLES[pathname] : null;
    const why = role ? allowed(req) : 'not found';
    if (why) { socket.end(`HTTP/1.1 ${why === 'not found' ? '404 Not Found' : '403 Forbidden'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); return; }
    // (no token, or not this server's: refused on a follower's socket, its frames small, with the owner's message)
    if ((role === 'owner' || role === 'host') && !tokenOk(tokenOfUpgrade(req))) { servers.follower.handleUpgrade(req, socket, head, ws => fail(ws, 'sharing a project needs this Silinx server\'s token')); return; }
    if ((role === 'host' || role === 'peer') && !TOPIC_RE.test(String(topic))) { socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); return; }
    // (an owner's or a host's, its token checked, waits in a budget of its own: on loopback every local user is one address,
    // and another one's idle followers would otherwise keep the owner's Share Project out, #8718)
    const owned = (role === 'owner' || role === 'host') && tokenOfUpgrade(req) !== null;
    servers[role].handleUpgrade(req, socket, head, ws => welcome(ws, role, topic, `${owned ? 'token ' : ''}${remoteOf(req)}`));
  });

  let waiting = 0;   // (the connections whose first message has not come yet, #4736)
  const byAddress = new Map();   // (those of each remote address, #6924)
  function welcome(ws, role, topic, address) {
    if (waiting >= (limits.waiting ?? RELAY_LIMITS.waiting) || (byAddress.get(address) ?? 0) >= (limits.perAddress ?? RELAY_LIMITS.perAddress)) { ws.on('error', () => {}); fail(ws, BUSY); return; }
    waiting++;
    byAddress.set(address, (byAddress.get(address) ?? 0) + 1);
    let first = true;
    const started = () => {
      if (!first) return;
      first = false;
      waiting--;
      const n = byAddress.get(address) - 1;
      if (n) byAddress.set(address, n); else byAddress.delete(address);
    };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    const p = role === 'host' || role === 'peer' ? meetings.welcome(ws, role, topic) : host.welcome(ws, role);
    ws.on('message', (data, binary) => { started(); p.message(data, binary); });
    ws.on('close', () => { started(); p.close(); });
    ws.on('error', () => {});
  }

  // (a connection that no longer answers: closed, its room's owner too)
  const beat = setInterval(() => {
    for (const ws of [...servers.owner.clients, ...servers.follower.clients, ...servers.peer.clients]) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, limits.ping);
  beat.unref?.();
  const close = () => { clearInterval(beat); for (const id of [...rooms.keys()]) closeRoom(id, 'the Silinx server stopped'); servers.owner.close(); servers.follower.close(); servers.peer.close(); };
  server.on('close', close);
  return { rooms, meetings: meetings.topics, waiting: () => waiting, waitingFrom: (address, { token = false } = {}) => byAddress.get(`${token ? 'token ' : ''}${address}`) ?? 0, close };
}
