// Silinx - a real board as a device of a simulated bench (#9248, docs/SPECIFICATION.md "Hardware in the loop"): a device the
// Simulation Properties set to real (`real`, core/bench-alone.js) is not simulated: its board, on a serial port, stands in
// for it, its UART cable carrying the board's bytes to and from the simulated devices, the bench paced to the wall clock
// (core/bench-realtime.js). A device of the run marked `real: true` is its kind's (core/bench-kinds.js 'real').
//
//   const sys = withRealDevices(cut.system, settings.real);           // marked
//   prepareSystem(sys, { …, real: async ({ id, baud, frame }) => channel });   // each one's channel, opened
//
// A channel: core/bench-realtime.js's ({ write(bytes), close() }), and join(engine), called with its device's engine once
// the bench is built: engine.receive(bytes) what the board sends (what it sent before too), engine.end(why) when it is gone.
//
// An ESP32 may run its real firmware in a QEMU of the local server instead (#9773, the Simulation Properties' `qemu`): the
// same way in, its channel the QEMU's (server/qemu-device.js); a device marked `qemu`, its flash image's path, too.
//
// Isomorphic ES module, no DOM.
import { linkEnd } from './bench-doc.js';
import { engineOf } from './bench-contract.js';
import { serialOptions } from './serial-line.js';

/** The System `sys` with its devices `ids` marked real (those it runs), and those of `qemu` ({ id: its flash image }) in a QEMU. */
export const withRealDevices = (sys, ids = [], qemu = {}) => (ids.length || Object.keys(qemu).length
  ? { ...sys, nodes: sys.nodes.map(n => (qemu[n.id] ? { ...n, real: true, qemu: qemu[n.id] } : ids.includes(n.id) ? { ...n, real: true } : n)) } : sys);

/** What stands for the real device `x` (its node's, its plan's), in a sentence. */
export const realWord = x => (x.qemu ? 'a QEMU' : 'a real board');

/** The real device `n` of `sys` (its cables among its links) in the run's plan: { id, link, baud, frame } (and qemu, its image),
 *  or { error }: a real board, a QEMU too, is reached by one UART cable, at a serial port's baud and frame. */
export function realPlan(sys, n) {
  const mine = sys.links.filter(l => [l.a, l.b].some(e => linkEnd(e)?.node === n.id));
  const other = mine.filter(l => l.kind !== 'uart');
  if (other.length) return { error: `${n.id}: ${realWord(n)} is on the bench by a UART cable alone: its cable${other.length > 1 ? 's' : ''} ${other.map(l => l.id).join(', ')} cannot reach it` };
  if (mine.length !== 1) return { error: `${n.id}: ${realWord(n)} needs one UART cable, its serial port's: it has ${mine.length || 'none'}` };
  const [l] = mine, e = [l.a, l.b].map(linkEnd).find(x => x.node === n.id), f = n.interfaces.find(x => x.name === e.iface);
  const link = { baud: f?.baud ?? 9600, frame: f?.frame ?? '8N1' };
  try { serialOptions(link); } catch (x) { return { error: `${n.id}: ${x.message}` }; }
  return { id: n.id, link: l.id, ...link, ...(n.qemu ? { qemu: n.qemu } : {}) };
}

/** The real boards `list` (the plan's) opened by open(board), one after another: { id: channel }. One that does not open:
 *  the others closed, its error thrown. */
export async function openReal(list, open) {
  const out = {};
  for (const r of list) {
    try {
      if (!open) throw new Error(r.qemu ? 'QEMU runs on the local server only' : 'its real board is not connected');
      out[r.id] = await open(r);
    } catch (e) {
      for (const c of Object.values(out)) await c.close();
      throw new Error(`${r.id}: ${e.message}`);
    }
  }
  return out;
}

/** The refusal of the stimulus file `path`, which sets a board's controls, in a run with the real boards `ids` (`qemu`: some in a QEMU). */
export const controlsWithReal = (path, ids, qemu = false) => `${path}: it sets a board's controls, in a run with ${qemu ? 'devices outside it' : 'real boards'} (${ids.join(', ')}): not together yet`;

/** A device set to run in QEMU, in a run of the browser edition, which has none (#9773). */
export const qemuNotHere = id => `${id}: set to run its firmware in QEMU, which needs Silinx's local server: the project's program is simulated here`;

/** A real device as the console says it, `at` its port's name: said once its port is open. */
export const realText = (r, at) => `${r.id} is the real board on ${at} (${r.baud} baud, ${r.frame}): the bench runs in real time`;

/** A device in a QEMU as the console says it, `version` its QEMU's: said once it runs. */
export const qemuText = (r, version) => `${r.id} runs ${r.qemu} in QEMU ${version}, its UART0 on the cable ${r.link} (${r.baud} baud, ${r.frame}): the bench runs in real time`;
/** The warning of a device in an Espressif's QEMU of a release from before its interrupts' correction, `release` (#11695). */
export const qemuOldText = (id, release) => `${id}: this computer's Espressif QEMU is the release ${release}: what a firmware receives while it boots can crash it (a fault of that QEMU, corrected in the release 20261109: github.com/espressif/qemu/releases)`;

/** How the bench of `nodes` (a run's, Map(id → node)) kept up with the wall clock, as the console says it; null: no real
 *  board in it. */
export function realLagText(nodes) {
  const lag = [...nodes.values()].map(n => engineOf(n)?.lag).find(Boolean);
  if (!lag) return null;
  return `the bench was at most ${Math.round(lag.maxMs)} ms behind real time${lag.lostMs >= 1 ? `, ${Math.round(lag.lostMs)} ms of it not caught up` : ''}`;
}
