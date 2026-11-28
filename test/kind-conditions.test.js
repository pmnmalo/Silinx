// No microcontroller architecture nor System node kind tested by its name outside the places listed (#6051, the
// architecture audit #5902): `arch === 'avr'` and `kind === 'mcu'` chains are spread over web/js, core/ and server/, so a
// new microcontroller or node kind edits each, and a chain that forgets one fails silently (the System Emulator's RP2040,
// #5909). A ratchet as test/family-conditions.test.js's: a new condition fails here; ARCH_ALLOWED and KIND_ALLOWED list
// today's (file: count), and an entry goes down or leaves once its file has fewer (the lists only shrink, as the
// NodeKind registry takes them: the audit's roadmap, wave 4). A condition counts when `arch` or `kind` is compared with
// one of the ids (MCU_BOARDS' architectures, NODE_KINDS), either side, or tested with a list's includes(); a `kind` of
// another thing (a project's 'design', a JTAG device's 'fpga') counts too: it is listed the same way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_KINDS, MCU_BOARDS } from '../core/system-doc.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARCHS = [...new Set(MCU_BOARDS.map(b => b.arch))];
// the conditions on a microcontroller's architecture of today
const ARCH_ALLOWED = new Map([
  ['web/js/circuit-draw-board.js', 1], ['web/js/system-emu-view.js', 3], ['web/js/system-firmware-ui.js', 2],
  ['web/js/system-implement-tree.js', 1], ['web/js/system-side.js', 3], ['core/avr-compile.js', 1],
  ['core/drawing-code.js', 2], ['core/node-main-sync.js', 1], ['core/processor-board.js', 4],
  ['core/system-build.js', 5], ['core/system-check.js', 1], ['core/system-controls.js', 1], ['core/system-emu.js', 6],
  ['core/system-host.js', 1], ['core/system-plan.js', 2], ['core/system-run.js', 2], ['core/system-sim-esp32.js', 1],
  ['core/system-sim-pic24.js', 1], ['core/system-sim-rp2040.js', 1], ['core/xc16-compile.js', 1],
]);
// the conditions on a node's kind of today
const KIND_ALLOWED = new Map([
  ['web/js/design-system.js', 10], ['web/js/device-menu.js', 1], ['web/js/drawings-regs.js', 1],
  ['web/js/link-open.js', 1], ['web/js/mode-change-ui.js', 1], ['web/js/processor-shield-ui.js', 1],
  ['web/js/project-kind-flag.js', 1], ['web/js/project-kind-step.js', 2], ['web/js/summary.js', 1],
  ['web/js/system-constraints-ui.js', 2], ['web/js/system-draw.js', 4], ['web/js/system-emu-open.js', 1],
  ['web/js/system-emu-view.js', 4], ['web/js/system-emulate-ui.js', 6], ['web/js/system-implement-tree.js', 5],
  ['web/js/system-open.js', 3], ['web/js/system-processes.js', 8], ['web/js/system-program-ui.js', 2],
  ['web/js/system-side.js', 10], ['web/js/system-simulate-ui.js', 4], ['web/js/zynq-ps-ui.js', 1],
  ['core/adept.js', 1], ['core/avr-compile.js', 1], ['core/drawing-code.js', 1], ['core/ft231x-jtag.js', 1],
  ['core/ftdi-jtag.js', 1], ['core/ila-link.js', 1], ['core/mode-change.js', 7], ['core/processor-shield.js', 3],
  ['core/project-defaults.js', 1], ['core/project-migrations.js', 1], ['core/project-nodes.js', 2],
  ['core/project-profile.js', 1], ['core/serial-line.js', 1], ['core/source-types.js', 3],
  ['core/system-alone.js', 1], ['core/system-build.js', 18], ['core/system-check-circuit.js', 1],
  ['core/system-check.js', 12], ['core/system-circuit.js', 3], ['core/system-constraints.js', 1],
  ['core/system-controls.js', 2], ['core/system-doc.js', 5], ['core/system-edit.js', 29], ['core/system-emu.js', 8],
  ['core/system-host.js', 3], ['core/system-layout.js', 1], ['core/system-models.js', 2], ['core/system-node.js', 1],
  ['core/system-plan.js', 2], ['core/system-program.js', 1], ['core/system-run.js', 6], ['core/system-top.js', 1],
  ['core/system-usb.js', 5], ['core/xcf.js', 1], ['core/zynq-ps.js', 1], ['server/avr-compile.js', 1],
  ['server/mcp-constraints.js', 1], ['server/mcp-link.js', 2], ['server/mcp-new-source.js', 1],
  ['server/mcp-settings.js', 3], ['server/mcp-system-sim.js', 2], ['server/mcp-system.js', 4],
  ['server/projects.js', 1], ['server/serial-monitor.js', 2], ['server/system-implement.js', 1],
  ['server/system-plan.js', 1], ['server/system-program.js', 1], ['server/zynq-ps-compile.js', 1],
]);

// `field` (arch, kind) compared with one of `ids` on either side, or a list of ids tested with includes(field)
function condition(ids, field) {
  const lit = `['"\`](?:${ids.join('|')})['"\`]`, f = `[\\w.?\\]\\)]*\\b${field}\\b`;
  return new RegExp(`(?:\\b${field}\\s*[=!]==?\\s*${lit})|(?:${lit}\\s*[=!]==?\\s*${f})|(?:\\[\\s*${lit}(?:\\s*,\\s*${lit})*\\s*\\]\\s*\\.includes\\(\\s*${f}\\s*\\))`);
}
const ARCH = condition(ARCHS, 'arch'), KIND = condition(NODE_KINDS, 'kind');

// the lines of a source that `re` matches: [line numbers]. Comments do not count.
function linesMatching(text, re) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    const code = line.replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\s\/\/\s.*$/, '');
    if (re.test(code)) out.push(i + 1);
  });
  return out;
}
/** A source's conditions on a microcontroller's architecture: [line numbers]. */
export const archConditions = text => linesMatching(text, ARCH);
/** A source's conditions on a node's kind: [line numbers]. */
export const kindConditions = text => linesMatching(text, KIND);

function sources(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const p = `${dir}/${e.name}`;
    return e.isDirectory() ? sources(p) : /\.m?js$/.test(e.name) ? [p] : [];
  });
}
// the counts of `find` per file of web/js, core/ and server/ against `allowed`: none new, none fewer than listed
function ratchet(find, allowed, what) {
  const found = new Map();
  for (const f of ['web/js', 'core', 'server'].flatMap(sources)) {
    const n = find(fs.readFileSync(path.join(ROOT, f), 'utf8')).length;
    if (n) found.set(f, n);
  }
  const fresh = [...found].filter(([f, n]) => n > (allowed.get(f) || 0)).map(([f, n]) => `${f}: ${n}`);
  assert.deepEqual(fresh, [], what);
  const gone = [...allowed].filter(([f, n]) => (found.get(f) || 0) < n).map(([f, n]) => `${f}: ${found.get(f) || 0} (listed: ${n})`);
  assert.deepEqual(gone, [], 'fewer than listed: lower or remove the entry');
}

test('#6051 the scan finds the conditions it is for, and not their ids elsewhere', () => {
  assert.deepEqual([ARCHS, NODE_KINDS], [['avr', 'pic24', 'rp2040', 'esp32'], ['fpga', 'mcu', 'terminal', 'circuit', 'design', 'broker']]);
  for (const line of ["if (b?.arch === 'avr') x();", "const pic = 'pic24' === board.arch;", "if (['rp2040', 'esp32'].includes(b.arch)) {}", 'x = arch !== `esp32`;']) {
    assert.deepEqual(archConditions(line), [1], line);
  }
  for (const line of ["if (n.kind === 'mcu') x();", "nodes.filter(n => n.kind !== 'terminal')", "if (['fpga', 'design'].includes(node.kind)) {}", "'broker' === x.kind"]) {
    assert.deepEqual(kindConditions(line), [1], line);
  }
  for (const line of ["const BOARD = { arch: 'avr' };", "// n.kind === 'mcu' in a comment", "addNode(s, { kind: 'mcu' })", "if (type === 'circuit') {}", "if (n.kind === nodeKind) {}"]) {
    assert.deepEqual([archConditions(line), kindConditions(line)], [[], []], line);
  }
});

test('#6051 no microcontroller architecture tested by its name, but those still listed', () => {
  ratchet(archConditions, ARCH_ALLOWED, 'conditions on a microcontroller\'s architecture: ask the board\'s or the architecture\'s description instead (core/system-doc.js MCU_BOARDS)');
});

test('#6051 no System node kind tested by its name, but those still listed', () => {
  ratchet(kindConditions, KIND_ALLOWED, 'conditions on a node\'s kind: ask the node kind\'s description instead (core/system-doc.js, core/system-edit.js NODE_KIND_NAMES)');
});
