// A System simulated in the Simulate task (#5581's part 3): Simulate Bench and Simulate Device open the System's simulation
// view (web/js/bench-sim-view.js) in a document of its own, `syssim:<file>` (as the
// System Emulator's `sysemu:<file>`), its System as saved, cut to the nodes that run (the
// Simulation Properties', or the node's: bench-open.js mountSimulation); a second run of another choice restarts it.
import { api } from './api.js';
import { S, activateDoc, findDoc, openDoc } from './app.js';
import { logError, uiLog } from './console.js';
import { h } from './ui.js';
import { statusLine } from './status-line.js';
import { readBenchModel } from '/core/bench-doc.js';
import { runName, runnableNodes, simulateSettingsOf } from '/core/bench-alone.js';
import { qemuNotHere } from '/core/bench-real.js';
import { isTrusted, untrustedMessage } from '/core/trust.js';
import { shownSystem } from './design-bench.js';

const docTitle = (sys, nodes) => (nodes?.length === 1 ? `Simulate (${sys.name}: ${nodes[0]})` : `Simulate (${sys.name})`);

// the serial ports of the real boards a run of `nodes` (undefined: the Simulation Properties') has: { ports, qemu ({ id: flash
// image }: its devices in a QEMU of the local server, #9773), build (the devices whose program is built: not theirs; null:
// every one) }; null: refused, said, or none chosen. In the browser edition, which has no QEMU, one set so is simulated: said
async function realPorts(nodes) {
  const sys = shownSystem()?.system, set = sys && simulateSettingsOf(S.project, sys);
  if (!set) return { ports: new Map(), qemu: {}, build: null };
  const ran = nodes ?? set.nodes ?? runnableNodes(sys);
  let qemu = Object.fromEntries(Object.entries(set.qemu).filter(([id]) => ran.includes(id)));
  if (!api.qemuSocket) { for (const id of Object.keys(qemu)) uiLog(`WARNING: ${runName('Simulate', nodes)}: ${qemuNotHere(id)}`, 'warn'); qemu = {}; }
  const ids = set.real.filter(id => ran.includes(id)), inQemu = Object.keys(qemu);
  if (inQemu.length && !isTrusted(S.project)) { logError(`${runName('Simulate', nodes)}: ${untrustedMessage(S.project.name, 'a QEMU on the bench', S.project)}`); return null; }
  const build = ids.length || inQemu.length ? ran.filter(id => !ids.includes(id) && !inQemu.includes(id)) : null;
  if (!ids.length) return { ports: new Map(), qemu, build };
  const r = await (await import('./bench-real-ports.js')).choosePorts(sys, ids, { project: S.project });
  if (!r) return null;
  if (r.error) { logError(`${runName('Simulate', nodes)}: ${r.error}`); return null; }
  return { ports: r.ports, qemu, build };
}

/** The System of `path` simulated, its nodes `nodes` (undefined: the Simulation Properties'); its view, or null. `mark`: makes
 *  its row's (web/js/sim-status.js beginSystem). */
export async function openSystemSimulation(path, { nodes, first = null, mark = null } = {}) {
  // (its real boards' serial ports first, on the click that runs it, #9248)
  const real = await realPorts(nodes);
  if (!real) return null;
  // (after the ports are asked for, never before: what it loads would come between them and the click)
  const run = await mark?.();
  try { return await openRun(path, { nodes, first, real, mark: run }); } catch (e) { await run?.failed(); throw e; } finally { run?.left(); }
}
async function openRun(path, { nodes, first, real, mark }) {
  const failed = async () => { await mark?.failed(); return null; };
  await first?.();
  await mark?.read();
  // (its microcontrollers' firmware built first when not built or out of date, #7787: the examples ship none)
  if (!await (await import('./firmware-first.js')).buildFirmwareFirst(path, real.build ?? nodes ?? null)) return failed();
  const id = `syssim:${path}`, pj = S.project.name;
  let r;
  try { r = readBenchModel(await api.readFile(pj, path), { path, project: pj }); } catch (e) { logError(`${runName('Simulate', nodes)}: ${path}: ${e.message}`); return failed(); }
  if (r.error) { logError(`${runName('Simulate', nodes)}: ${path}: ${r.error}`); return failed(); }
  const sys = r.system;
  const { mountSimulation } = await import('./bench-open.js');
  if (S.project?.name !== pj) return null;   // another project opened meanwhile (#1231)
  const mount = d => {
    const lost = d.sim?.addresses() ?? [];   // (its breakpoints by address, the run's before, #4690: said)
    d.sim?.destroy();
    d.marks?.closed();
    d.marks = mark?.opened();
    d.sim = mountSimulation(d.host, { lost, system: () => sys, nodes: () => nodes, status: d.status, ports: real.ports, qemu: real.qemu, onRunStart: d.marks?.onRunStart, onRunEnd: d.marks?.onRunEnd });
    d.title = docTitle(sys, nodes);
    const label = d.tab?.querySelector('.tlabel');
    if (label) label.textContent = d.title;
  };
  const open = findDoc(id);
  if (open) { mount(open); activateDoc(open); return open.sim; }
  let doc = null;
  openDoc({ id, title: docTitle(sys, nodes), icon: 'system',
    create(el, d) {
      // (the System editor's Try it panel's look: its styles, its lighter green, docs/UI-GUIDELINES.md)
      d.host = h('div', { class: 'sys-sim-host try-it-body' });
      d.status = statusLine();   // (its run's time, its last line: docs/UI-GUIDELINES.md)
      el.append(h('div', { class: 'asm-editor system-editor sys-sim-doc' }, d.host, d.status.el));
      doc = d;
      mount(d);
      return { destroy: () => { d.sim?.destroy(); d.marks?.closed(); } };
    } });
  return doc?.sim ?? findDoc(id)?.sim ?? null;
}
