// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a device in the interface (#7604, core/device-change.js, the maintainer's decisions): its row's menu in the Design
// pane and its part's on the bench. A dialog lists the boards it can become (an FPGA board, any family's) and says what the
// change does (its interfaces, cables and wires kept, moved or removed; its constraints remapped by its pins' names); then
// one command, its Undo the project's (web/js/history.js), a version kept first (web/js/versions-risky.js 'Change Device'):
// the bench written with the new board where the old one was; a multi-device project's device's constraints remapped
// (its name its old board's default: the new board's, its folder with it); a single device's board, device and toolchain
// as Design Properties sets them (its folder renamed with its board, #7410), then its constraints. The MCP's change_device
// the same (server/mcp-device-change.js). Loaded when used.
import { S, app, findDoc, flushDoc, moveFolder } from './app.js';
import { saveProjectJson } from './design.js';
import { api } from './api.js';
import { h, dialog, runAction } from './ui.js';
import { appLog, commandError } from './console.js';
import { t } from './i18n.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { BENCH_PATH } from '/core/system-doc.js';
import { isSystemProject } from '/core/project-kind.js';
import { partDefOf } from '/core/circuit-parts.js';
import { elaborate } from '/core/compile.js';
import { deviceDir, deviceSub } from '/core/import-source.js';
import { toolchainsFor } from '/core/family-profile.js';
import { constraintsExtOf, deviceLabel } from '/packages/silinx-fpga/src/parts.js';
import { nodeConstraintsPath } from '/core/system-constraints.js';
import { renameNode } from '/core/bench-node.js';
import * as C from '/core/device-change.js';

const tree = () => filesState.fileTree || [];
const log = (line) => appLog(line.replace(/^WARNING: /, ''), /^WARNING: /.test(line) ? 'warn' : 'info');
const named = (p) => String(p.label || p.id);

// the top module `top`'s ports, as I/O Pin Planning reads them; null when it does not elaborate
function portsOf(top) {
  const d = top ? elaborate(designState.lib, top) : null;
  return d?.top ? d.top.ports.map((p) => { const t = p.sig.t, bus = t.w > 1 || (t.kind === 'logic' && !t.scalar); return { name: p.name, dir: p.dir, width: t.w, msb: bus ? t.left : null, lsb: bus ? t.right : null, bus }; }) : null;
}

// its constraints remapped onto the new board, written at `path`: said
async function writeConstraints({ text, fromDevice, from, to, connectors, top, path, label }) {
  const ports = portsOf(top);
  if (!top || !ports) { appLog(`WARNING: ${label}: its constraints not written: ${top ? `the ports of ${top} cannot be read` : 'no top module'} (I/O Pin Planning)`, 'warn'); return; }
  const r = C.remapConstraints({ text, fromDevice, from, to, connectors, top, ports });
  await api.writeFile(S.project.name, path, r.text);
  for (const l of C.constraintsLines(label, path, r, to.name)) log(l);
}

// the board a part is on now, resolved (null: a device's own chip)
const boardOf = (p) => (C.partBoard(p) ? C.resolveTarget({ board: C.partBoard(p), variant: p.variant ?? null }).board : null);

// a multi-device project's device changed (`r` changedBenchPart's)
async function changeNode(p, r) {
  const label = named(p), m = r.model;
  const ids = m.parts.filter((x) => x.id !== p.id).map(named), roots = tree().map((f) => f.split('/')[0]);
  const to = C.followName(label, C.partBoard(p), r.target.board.id, [...ids, ...roots]);
  const model = to === label ? m : renameNode(m, p.id, to).model ?? m;
  const oldPath = nodeConstraintsPath({ id: label, kind: 'fpga', board: C.partBoard(p), variant: p.variant, module: p.module, constraints: p.constraints });
  const text = tree().includes(oldPath) ? await api.readFile(S.project.name, oldPath) : null;
  await api.writeFile(S.project.name, BENCH_PATH, JSON.stringify(model, null, 2));
  if (to !== label && tree().some((f) => f.startsWith(`${label}/`))) await moveFolder(label, to);
  const now = model.parts.find((x) => x.id === p.id), at = (f) => (to !== label && f.startsWith(`${label}/`) ? to + f.slice(label.length) : f);
  const path = at(nodeConstraintsPath({ id: to, kind: 'fpga', board: r.target.board.id, variant: now.variant, module: now.module, constraints: now.constraints }));
  const from = boardOf(p);
  await writeConstraints({ text, fromDevice: from?.device ?? null, from, to: r.target.board, connectors: r.interfaces.connectors, top: now.module, path, label: to });
  if (text != null && at(oldPath) !== path) appLog(`${to}: ${at(oldPath)} kept, no longer its constraints file`, 'info');
}

// a single device's changed: its board, device and toolchain as Design Properties sets them, its folder with its board
async function changeSingle(p, r) {
  const pj = S.project, before = structuredClone(pj), t = r.target.board;
  const text = pj.constraints && tree().includes(pj.constraints) ? await api.readFile(pj.name, pj.constraints) : null;
  const from = pj.board ? C.resolveTarget({ board: pj.board, variant: p.variant ?? null }).board : null, fromDevice = pj.device;
  await api.writeFile(pj.name, BENCH_PATH, JSON.stringify(r.model, null, 2));
  const tc = toolchainsFor(t.device, { standalone: api.standalone });
  Object.assign(pj, { board: t.id, device: t.device, synthTool: tc.only ?? (tc.ids.includes(pj.synthTool) ? pj.synthTool : tc.ids[0]) });
  if (pj.constraints) pj.constraints = C.constraintsFor(pj.constraints, t.device);
  await saveProjectJson();
  const { folderWithBoard } = await import('./device-change.js');
  await folderWithBoard(before);
  await (await import('./project.js')).reloadProject();
  appLog(`Device set to ${deviceLabel(S.project.device)} (board ${t.id}).`, 'info');
  // (its clock and its inputs' levels the defaults of its top's generics, #3710, as Design Properties does)
  const board = app.projectBoard();
  if (board && await (await import('./board-top.js')).boardTop(S.project, board, app.log)) await (await import('./project.js')).reloadProject();
  const now = S.project, path = now.constraints || `${deviceSub(now, 'constraints')}/top${constraintsExtOf(now.device)}`, label = deviceDir(now) ?? named(p);
  await writeConstraints({ text, fromDevice, from, to: t, connectors: r.interfaces.connectors, top: now.top, path, label });
  if (!now.constraints && now.top) { now.constraints = path; await saveProjectJson(); }
  const was = before.constraints && C.movedPath(before.constraints, deviceDir(before), deviceDir(now));
  if (text != null && was && was !== path) appLog(`${label}: ${was} kept, no longer its constraints file`, 'info');
}

/** The Change… dialog of the bench's part `p` (the Circuit editor `ed`'s model): the board chosen, or null. */
async function choose(m, p) {
  const targets = C.fpgaTargets(p), sel = h('select', { class: 'chg-board' }, ...targets.map((x, i) => h('option', { value: String(i) }, x.label)));
  const said = h('ul', { class: 'chg-lines' });
  const preview = () => {
    const r = C.changedBenchPart(m, p.id, targets[Number(sel.value)]);
    said.replaceChildren(...(r.error ? [r.error] : [...r.lines.slice(1), `its constraints remapped onto the ${r.target.part.title}'s pins by their names, the others by Auto-assign from Board`]).map((l) => h('li', {}, t(l.replace(/^WARNING: /, '')))));   // (in the page's language as they change)
  };
  sel.addEventListener('change', preview);
  preview();
  const ok = await dialog({
    title: 'Change Device', width: 560, className: 'device-change-board',
    body: h('div', {}, h('p', {}, `${named(p)}, its ${partDefOf(p)?.title ?? p.type}, becomes:`), sel, h('p', {}, 'What changes:'), said,
      h('p', {}, 'A version of the project is kept first; one Undo brings it back.')),
    buttons: [{ label: 'Change', value: true, primary: true }, { label: 'Cancel', value: null }],
  });
  return ok ? targets[Number(sel.value)] : null;
}

/** The bench's part `id` (the Circuit editor `ed` of bench.circ.json) changed for another board (#7604). */
export async function changeDevicePart(ed, id) {
  const d = findDoc(`circ:${BENCH_PATH}`);
  if (d?.dirty) await flushDoc(d);
  const m = ed.getModel(), p = m.parts?.find((x) => x.id === id);
  if (!S.project || !C.isFpgaDevice(p)) return;
  const target = await choose(m, p);
  if (!target) return;
  await runAction(`Change Device ${named(p)}`, async () => {
    const r = C.changedBenchPart(ed.getModel(), id, target);
    if (r.error) { commandError('Change Device', r.error); return; }
    for (const l of r.lines) log(l);
    await (isSystemProject(S.project) ? changeNode(p, r) : changeSingle(p, r));
    await (await import('./project.js')).reloadProject();
  });
}

/** The Design pane's row's Change… of the device `node` (a System's node; a single device's: none): its part on the bench. */
export async function changeDevice(node) {
  const { openCircuit } = await import('./drawings.js');
  await openCircuit(BENCH_PATH);
  const ed = findDoc(`circ:${BENCH_PATH}`)?.circuitEditor;
  const p = ed?.getModel().parts?.find((x) => C.isFpgaDevice(x) && (!isSystemProject(S.project) || named(x) === node?.id));
  if (p) await changeDevicePart(ed, p.id);
}
