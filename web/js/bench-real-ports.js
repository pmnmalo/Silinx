// A bench's real boards in the page (#9248, docs/SPECIFICATION.md "Hardware in the loop"): the devices set to real, each its
// board on a Web Serial port. The port is asked for on the click that starts the run (the browser shows its chooser only
// then), before anything is built, and kept for the next runs of the page; it is opened last, the bench ready in its worker
// (web/js/bench-remote.js), the bytes both ways passed between the port and the worker. A device set to run in QEMU (#9773) is
// joined the same way, its QEMU's socket (web/js/bench-qemu.js) in the port's place.
//
//   const r = await choosePorts(sys, ids, { project });        // { ports: Map(device → port) } | { error } | null: none chosen
//   const boards = await joinPorts(plan.real, ports, { onBytes, onEnd });   // { write(id, bytes), tell(id, m), close(), said, warned }
import { isTrusted, untrustedMessage } from '../../core/trust.js';
import { openReal, realText, qemuText, qemuOldText } from '../../core/bench-real.js';
import { mcuBoard } from '../../core/bench-doc.js';
import { SerialLine, portFilters, serialPortText, webSerialMissing } from '../../core/serial-line.js';

const BOOT_MS = 2000;       // (an Arduino restarts when its port opens: its bootloader's time, the local server's too)
const OVER = 'the run is over';
const kept = new Map();     // (each device's port, chosen in this page: `project device board`)
const closing = new Map();  // (a port still closing, its promise: opened again only then)
const keyOf = (project, n) => `${project.name} ${n.id} ${n.board}`;

/** The device `id`'s port forgotten: asked for again at the next run. */
export function forgetPort(project, id) { for (const k of kept.keys()) if (k.startsWith(`${project.name} ${id} `)) kept.delete(k); }

/** The Web Serial ports of the devices `ids` (the real ones a run has) of the System `sys`, each asked for once: a project
 *  not trusted refused first, as programming a board is. null: the user chose none. */
export async function choosePorts(sys, ids, { project, nav = globalThis.navigator }) {
  const ports = new Map(), nodes = ids.map(id => sys.nodes.find(n => n.id === id)).filter(Boolean);
  if (!nodes.length) return { ports };
  if (!isTrusted(project)) return { error: untrustedMessage(project.name, 'a real board on the bench', project) };
  const missing = webSerialMissing(nav);
  if (missing) return { error: `${nodes[0].id}: ${missing}` };
  for (const n of nodes) {
    const key = keyOf(project, n);
    if (!kept.has(key)) {
      try { kept.set(key, await nav.serial.requestPort({ filters: portFilters(n) })); } catch (e) {
        if (e?.name === 'NotFoundError') return null;
        // (the click's time over: a second board's chooser after a long first one)
        return { error: `${n.id}: ${e?.name === 'SecurityError' ? 'the browser asks for its serial port only right after a click: run it again' : e.message}` };
      }
    }
    if ([...ports.values()].includes(kept.get(key))) { kept.delete(key); return { error: `${n.id}: its serial port is another device's: run it again and choose its own` }; }
    ports.set(n.id, kept.get(key));
  }
  return { ports };
}

/** The boards of a run's plan (`list`: core/bench-real.js realPlan's) opened on their `ports`: onBytes(id, bytes) what each
 *  sends, onEnd(id, why) when it is gone, onUnread(id, n) the bytes a QEMU's program did not read; `sys` the run's; `qemuSocket()`:
 *  the socket of a QEMU, the local server's (null: none here). Throws when one does not open, the others closed. `signal`: the
 *  run over (its view closed, its worker failed), its ports closed at once, one still opening or waited for too. */
export async function joinPorts(list, ports, { sys, project, onBytes, onEnd, onUnread = () => {}, signal = null, bootMs = BOOT_MS, qemuSocket = null }) {
  const said = [], warned = [];
  const openIn = async r => {
    if (!qemuSocket) throw new Error('QEMU runs on the local server only');
    const q = await (await import('./bench-qemu.js')).openQemu(await qemuSocket(), { project: project.name, machine: mcuBoard(sys.nodes.find(n => n.id === r.id).board).qemu, flash: r.qemu },
      { signal, onBytes: b => onBytes(r.id, b), onEnd: why => onEnd(r.id, why), onUnread: n => onUnread(r.id, n) });
    said.push(qemuText(r, q.version));
    if (q.old) warned.push(qemuOldText(r.id, q.old));
    return q;
  };
  const open = async r => {
    const port = ports.get(r.id), node = sys.nodes.find(n => n.id === r.id);
    if (!port) throw new Error('its real board is not connected');
    await closing.get(port);
    if (signal?.aborted) throw new Error(OVER);
    let last = Promise.resolve(), over = false;
    const end = why => { if (!over) { over = true; forgetPort(project, r.id); onEnd(r.id, why); } };
    const line = new SerialLine(port, r, { onBytes: b => onBytes(r.id, b), onClose: e => { if (e) end(e.message); } });
    const opening = line.open();
    let shut = null;
    const close = () => shut ??= (() => {
      over = true;
      const p = opening.then(() => line.close()).catch(() => {}).finally(() => { if (closing.get(port) === p) closing.delete(port); });
      closing.set(port, p);
      return p;
    })();
    signal?.addEventListener('abort', close, { once: true });
    try { await opening; } catch (e) { forgetPort(project, r.id); throw new Error(`${serialPortText(port.getInfo?.())} did not open: ${e.message}`); }
    if (mcuBoard(node.board)?.portResets && !shut) await new Promise(ok => { setTimeout(ok, bootMs); signal?.addEventListener('abort', ok, { once: true }); });
    if (shut) throw new Error(OVER);
    said.push(realText(r, serialPortText(port.getInfo?.())));
    return {
      // (one write after another: a port has one writer at a time)
      write: bytes => { last = last.then(() => (over ? null : line.write(bytes))).catch(e => end(e.message)); },
      close,
    };
  };
  const lines = await openReal(list, r => (r.qemu ? openIn(r) : open(r)));
  return { said, warned, write: (id, bytes) => lines[id]?.write(bytes), tell: (id, m) => lines[id]?.tell?.(m), close: () => { for (const l of Object.values(lines)) l.close(); } };
}
