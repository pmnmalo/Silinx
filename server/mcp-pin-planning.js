// The MCP server's I/O Pin Planning (#5877), the interface's (web/js/pinplanner.js): the project's constraints file edited
// in its device's format (UCF, PCF, LPF, CST, CCF, PDC, XDC, QSF), the top's port bits on pins, by core/pin-planning.js
// (Clear All, Auto-assign from Board, a pin per net, the attributes the format writes; its checks and their messages).
// constraints_wizard, the Constraints Wizard's tool of before (its interface gone), answers deprecated: pin_planning
// with auto, its new file's name and folder the project's constraints file when it has none.
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT } from './mcp-util.js';
import { askedNode } from './mcp-node.js';
import { FILE_RE } from '../core/ident.js';
import { packagePinNames } from '../core/package-pin-names.js';
import { topGenerics } from '../core/board-constraints.js';
import { deviceSub } from '../core/import-source.js';

const PINS = { type: 'object', additionalProperties: { type: 'string' }, description: 'Pins given: { net: pin }, e.g. { "led<0>": "M5", "clk": "B8" }; "" takes a net off its pin.' };
const ATTRIBUTES = { type: 'object', additionalProperties: { type: 'object', properties: { iostandard: STR('The I/O standard (LVCMOS33…).'), pull: STR('up, down, keeper or none.'), drive: STR('The drive, mA.'), slew: STR('slow, fast or quietio.') }, additionalProperties: false },
  description: 'The attributes of nets on a pin, those the format writes: { net: { iostandard, pull, drive, slew } }, e.g. { "led<0>": { "drive": "8" } }; "none" takes one off.' };
const GONE = 'WARNING: constraints_wizard is deprecated (#5877): pin_planning edits the project\'s constraints file.';

// the top's ports as I/O Pin Planning reads them and its generics' names (#8481), { ports, generics }, or the error that
// stops it (change_device's too, #7604)
// node: the bench's device whose top it is, its own folder's modules first (#10308)
export async function topPorts(name, pj, top, node = null) {
  const { compile, elaborate } = await import('../core/compile.js');
  const { primitiveSources } = await import('../core/unisim.js');
  const { viewSourcesOf } = await import('./mcp-util.js');
  const { deviceSources, nodeSources } = await import('../core/device-sources.js');
  const every = await viewSourcesOf(name, pj, false), design = (node != null ? deviceSources(every, node) : nodeSources(pj, every)).filter(x => (x.role || 'design') === 'design');
  const lib = compile([...primitiveSources(design), ...design]);
  const d = elaborate(lib, top);
  if (!d.top) throw toolError(`The ports of '${top}' cannot be read: ${(d.diags || []).find(x => x.severity === 'error')?.message || 'it does not elaborate'}.`);
  const ports = d.top.ports.map(p => { const t = p.sig.t; const bus = t.w > 1 || (t.kind === 'logic' && !t.scalar); return { name: p.name, dir: p.dir, width: t.w, msb: bus ? t.left : null, lsb: bus ? t.right : null, bus }; });
  return { ports, generics: topGenerics(d.top) };
}

/** I/O Pin Planning's edits of project `name`'s constraints file; path: the file made when the project has none
 *  (default <device's folder>/constraints/<its top>.<ext>, #8302); a file not there yet starts from the board's pins. */
async function planProject(name, { clear = false, auto = false, pins = {}, attributes, path: newPath = null, node = null }) {
  const pj = await readProject(name);
  // (a device of a multi-device project: its own constraints file, its top a Library module's too, #8301)
  if (node != null) return planNode(name, pj, node, { clear, auto, pins, attributes });
  const { systemOnBench } = await import('../core/project-devices.js');
  if (!pj.top && systemOnBench(pj)) throw toolError(`the project '${name}' has several devices: say which device's pins (node)`);
  if (!pj.top) throw toolError(`the project '${name}' has no top module: set_top first`);
  const { constraintsExtOf } = await import('../packages/silinx-fpga/src/parts.js');
  const { planPins } = await import('../core/pin-planning.js');
  const { ports, generics } = await topPorts(name, pj, pj.top);
  const { resolveBoard } = await import('./devices.js');
  const b = pj.board ? resolveBoard(pj.board, { part: pj.device.part }) : null;
  const board = b ? { ...b.board, device: b.device, resources: b.resources } : null;
  const tree = await P.fileTree(name);
  const has = !!pj.constraints && tree.includes(pj.constraints);
  const path = pj.constraints || newPath || `${deviceSub(pj, 'constraints')}/${pj.top}${constraintsExtOf(pj.device)}`;
  if (!pj.constraints && tree.includes(path)) throw toolError(`${path} already exists: choose another name.`);
  const text = has ? await P.readFile(name, pj.constraints) : null;
  let r;
  // (no file yet, the first time a module is top: the board's pins by its ports' names, as the interface's, #8302)
  try { r = planPins({ device: pj.device, board, top: pj.top, ports, generics, text, clear, auto: auto || (!has && !!board), pins, attributes, pinNames: await packagePinNames(pj.device) }); } catch (e) { throw toolError(e.message); }
  await P.writeFile(name, path, r.text);
  if (!pj.constraints) await P.updateProject(name, x => ({ ...x, constraints: path }));
  const { lines, n } = planLines(r, { path, has, top: pj.top, board });
  if (!pj.constraints) lines.push(`${path} is the project's constraints file.`);
  return { text: lines.join('\n'), data: { project: name, path, module: pj.top, assigned: n, nets: r.nets.length, unassigned: r.unassigned, constraints: (await P.readProject(name)).constraints } };
}

// the lines of a plan `r` of `path` (`has`: it existed) for the top `top` on the board `board`
function planLines(r, { path, has, top, board }) {
  const n = Object.keys(r.assignments).length;
  const lines = [`I/O Pin Planning: ${has ? 'saved' : 'created'} ${path} for ${top}: ${n} of ${r.nets.length} net(s) on a pin${board ? ` of the ${board.name}` : ''}.`];
  if (r.auto) {
    const dirN = r.auto.byDirection.reduce((k, d) => k + d.nets.length, 0);
    lines.push(`Auto-assign: ${Object.keys(r.auto.assignments).length} I/Os assigned from ${board.name}${dirN ? `, ${dirN} by direction (${r.auto.byDirection.map(d => `${d.port} → ${d.nets.map(([, l]) => l).join(', ')}`).join('; ')})` : ''}.`);
  }
  if (r.unassigned.length) lines.push(`WARNING: no pin for ${r.unassigned.join(', ')}${r.auto?.unmatched.length ? ' (not on the board by its name)' : ''}.`);
  for (const w of r.warnings) lines.push(`WARNING: ${w}.`);
  return { lines, n };
}

/** I/O Pin Planning of the FPGA device `node` of the multi-device project `name` (`pj` its silinx.json, #8301), as the
 *  interface's (web/js/bench-constraints-ui.js openNodePins): its top module's ports (a Library module's too) on its
 *  board, in its constraints file (core/bench-constraints.js nodeConstraintsIn: its own, else its folder's), the file
 *  recorded as the device's when it named none. */
async function planNode(name, pj, node, { clear, auto, pins, attributes }) {
  const { projectBenchModel } = await import('./mcp-bench-top.js');
  const { readBenchModel, systemFileText } = await import('../core/bench-doc.js');
  const { nodeConstraintsIn, isFpga } = await import('../core/bench-constraints.js');
  const { nodeBoard, nodeDevice } = await import('../core/bench-fpga-project.js');
  const { changeNode } = await import('../core/bench-edit.js');
  const { planPins } = await import('../core/pin-planning.js');
  const file = await projectBenchModel(name);
  if (!file) throw toolError(`node: the project '${name}' has no bench (bench.circ.json)`);
  const old = await P.readFile(name, file);
  const r0 = readBenchModel(old, { path: file, project: name });
  if (r0.error) throw toolError(`${file}: ${r0.error}`);
  const fpgas = r0.system.nodes.filter(isFpga);
  const n = fpgas.find(x => String(x.id).toLowerCase() === String(node).toLowerCase());
  if (!n) throw toolError(`node: no FPGA device '${node}' on the bench (${fpgas.map(x => x.id).join(', ') || 'none'})`);
  // (the interface's messages, web/js/bench-constraints-ui.js openNodePins)
  if (!n.module) throw toolError(`${n.id}: an FPGA with no module`);
  const device = nodeDevice(n), board = nodeBoard(n);
  if (!device) throw toolError(`${n.id}: no FPGA board '${n.board}'`);
  const tree = await P.fileTree(name), path = nodeConstraintsIn(n, tree), has = tree.includes(path);
  const { ports, generics } = await topPorts(name, pj, n.module, n.id);
  let r;
  try { r = planPins({ device, board, top: n.module, ports, generics, text: has ? await P.readFile(name, path) : null, clear, auto: auto || (!has && !!board), pins, attributes, pinNames: await packagePinNames(device) }); } catch (e) { throw toolError(e.message); }
  await P.writeFile(name, path, r.text);
  const { lines, n: count } = planLines(r, { path, has, top: n.module, board });
  if (n.constraints !== path) {
    const c = changeNode(r0.system, n.id, { constraints: path });
    if (c.error) throw toolError(c.error);
    await P.writeFile(name, file, systemFileText(file, c.system, old));
    lines.push(`${path} is ${n.id}'s constraints file.`);
  }
  return { text: lines.join('\n'), data: { project: name, node: n.id, path, module: n.module, assigned: count, nets: r.nets.length, unassigned: r.unassigned } };
}

export const PIN_PLANNING_TOOLS = [
  {
    name: 'pin_planning', title: 'I/O Pin Planning',
    description: 'Edit the project\'s constraints file as I/O Pin Planning does, in the device\'s format (UCF, PCF, LPF, CST, CCF, PDC, XDC, QSF): the top\'s port bits on pins. In order: the file\'s pins read; clear (Clear All); auto (Auto-assign from Board: each bit on a board pin by its name, clk, led, sw, btn, seg, an…, then by direction, the clock\'s period from the board); the pins given (x, or x<3>); the attributes the format writes. A UCF and an XDC are edited in place. Refused, the file unchanged: a syntax error, a pin given twice or not of the package or, except in a UCF or an XDC, an I/O standard off its bank\'s voltage. With no file, it makes constraints/top.<ext>. check_constraints checks it.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, clear: { type: 'boolean', description: 'Clear All first: every pin and clock taken off (default false).' },
      auto: { type: 'boolean', description: 'Auto-assign from Board (default false; a file not there yet, its top\'s first, always starts from the board\'s pins).' }, pins: PINS, attributes: ATTRIBUTES,
      node: STR('With several devices on the bench, the FPGA device: its top module\'s pins in its constraints file (its own, else the one of its folder, then recorded as its own).'),
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: ({ project: name, clear, auto, pins, attributes, node }) => planProject(name, { clear, auto, pins, attributes, node }),
  },
  {
    name: 'constraints_wizard', title: 'Constraints Wizard (deprecated: pin_planning)',
    description: 'Deprecated (#5877): pin_planning, which edits the project\'s constraints file. Runs it with auto; module, the top\'s only; name and location, the file made when the project has none.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, module: STR('The top module (pin_planning plans the top\'s pins).'), name: STR('The file\'s name, when the project has no constraints file.'), location: STR('Its folder (default constraints).'),
      pins: PINS, attributes: ATTRIBUTES, node: STR('As pin_planning\'s: its module and its constraints file, no name nor location.'),
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module, name: file, location, pins, attributes, node: asked }) {
      const pj = await readProject(name);
      const node = await askedNode(name, pj, asked);
      if (node !== undefined) {
        if (module || file || location) throw toolError(`node: give no module, name or location with it (its own top, its own constraints file). ${GONE.slice(9)}`);
        const r = await planProject(name, { auto: true, pins, attributes, node });
        return { ...r, text: `${r.text}\n${GONE}` };
      }
      if (module && String(module).toLowerCase() !== String(pj.top ?? '').toLowerCase()) throw toolError(`module: pin_planning plans the top's pins (${pj.top || 'none'}): set_top ${module} first. ${GONE.slice(9)}`);
      if ((file || location) && pj.constraints) throw toolError(`name, location: the project's constraints file is ${pj.constraints}, which pin_planning edits. ${GONE.slice(9)}`);
      let path = null;
      if (file || location) {
        const { constraintsExtOf } = await import('../packages/silinx-fpga/src/parts.js');
        const ext = constraintsExtOf(pj.device);
        const loc = String(location ?? deviceSub(pj, 'constraints')).trim().replace(/\/+$/, '');
        const base = String(file ?? 'top').trim().replace(new RegExp(`\\${ext}$`, 'i'), '');
        if (!FILE_RE.test(base)) throw toolError('Enter a valid file name (letters, digits, _ and -).');
        if (!/^[A-Za-z0-9_/-]+$/.test(loc) || loc.split('/').some(x => !x || x.startsWith('.')) || /^build(\/|$)/i.test(loc)) throw toolError('Invalid location.');
        path = `${loc}/${base}${ext}`;
      }
      const r = await planProject(name, { auto: !!pj.board, pins, attributes, path });
      return { ...r, text: `${r.text}\n${GONE}` };
    },
  },
];
