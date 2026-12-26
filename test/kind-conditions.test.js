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
import { NODE_KINDS, MCU_BOARDS } from '../core/bench-doc.js';
import { BUILDS } from '../core/device-classes.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARCHS = [...new Set(MCU_BOARDS.map(b => b.arch))];
// the conditions on a microcontroller's architecture of today
const ARCH_ALLOWED = new Map([
  ['web/js/circuit-draw-board.js', 1],
  ['web/js/bench-implement-tree.js', 1], ['core/avr-compile.js', 1],
  ['core/drawing-code.js', 1],
  ['core/bench-check.js', 1],
  ['core/bench-plan.js', 4] /* isMsp430, isStm32 and isRp2040C among them, #7899: tests of the board's `build` before, not counted */,
  ['core/bench-sim-rp2040.js', 1], ['core/xc16-compile.js', 1],
]);
// the conditions on a build's name of today (#7899: a board's or a plan's `build`, core/device-classes.js BUILDS)
const BUILD_ALLOWED = new Map([
  ['web/js/api-local-build.js', 1], ['web/js/bench-stm32-program.js', 1], ['web/js/try-routine-ui.js', 1],
  ['core/arm-boards.js', 1], ['core/bench-plan.js', 5], ['core/mcu-memory.js', 1], ['core/msp430-program.js', 1],
  ['core/program-vars.js', 1], ['core/try-c-esp32c3.js', 1], ['core/try-c-rp2040.js', 1], ['server/bench-build-all.js', 1],
]);
// the conditions on a node's kind of today
const KIND_ALLOWED = new Map([
  ['web/js/design-bench.js', 8], ['web/js/device-menu.js', 1], ['core/regmap-header.js', 2] /* the Header's place, drawings-regs.js's and design-bench.js's mcuFolder, #8948 */,
  ['web/js/link-open.js', 1], ['web/js/processor-shield-ui.js', 1],
  ['web/js/summary.js', 1],
  ['web/js/bench-constraints-ui.js', 1], ['web/js/bench-emu-open.js', 1],
  ['web/js/bench-emu-view.js', 1], ['web/js/bench-emulate-ui.js', 1], ['web/js/bench-implement-tree.js', 4],
  ['web/js/bench-open.js', 3], ['web/js/bench-processes.js', 5], ['web/js/bench-program-ui.js', 1],
  ['web/js/bench-simulate-ui.js', 4], ['web/js/zynq-ps-ui.js', 1],
  ['core/adept.js', 1], ['core/avr-compile.js', 1], ['core/bench-fpga-build.js', 1], ['core/drawing-code.js', 1],
  ['core/ftdi-jtag.js', 1], ['core/ila-link.js', 1], ['core/lattice-sram.js', 1],
  ['core/processor-shield.js', 3],
  ['core/project-devices.js', 1], ['core/project-migrations.js', 2], ['core/project-device-info.js', 4],
  ['core/serial-line.js', 1], ['core/source-types.js', 3],
  ['core/bench-alone.js', 1], ['core/bench-build.js', 14], ['core/bench-check-circuit.js', 1],
  ['core/bench-check.js', 12], ['core/bench-circuit.js', 3], ['core/bench-constraints.js', 1],
  ['core/bench-controls.js', 2], ['core/bench-doc.js', 5], ['core/bench-edit.js', 29], ['core/bench-emu.js', 5],
  ['core/bench-host.js', 2], ['core/bench-layout.js', 1], ['core/bench-models.js', 1], ['core/bench-fpga-project.js', 1],
  ['core/bench-plan.js', 2], ['core/bench-run.js', 3],
  ['core/bench-usb.js', 5], ['core/xcf.js', 1], ['core/zynq-ps.js', 1], ['core/zynq-ps-compile.js', 1], ['server/avr-compile.js', 1],
  ['server/mcp-link.js', 2],
  ['server/mcp-settings.js', 1], ['server/mcp-bench-sim.js', 2], ['server/mcp-bench.js', 3],
  ['server/serial-monitor.js', 2],
  ['server/bench-program.js', 1],
]);

// `field` (arch, kind) compared with one of `ids` on either side, or a list of ids tested with includes(field)
function condition(ids, field) {
  const lit = `['"\`](?:${ids.join('|')})['"\`]`, f = `[\\w.?\\]\\)]*\\b${field}(?!\\w)`;
  return new RegExp(`(?:\\b${field}\\s*[=!]==?\\s*${lit})|(?:${lit}\\s*[=!]==?\\s*${f})|(?:\\[\\s*${lit}(?:\\s*,\\s*${lit})*\\s*\\]\\s*\\.includes\\(\\s*${f}\\s*\\))`);
}
// (nodeArch(node), core/bench-doc.js, is an architecture too, #7899)
const ARCH = condition(ARCHS, '(?:arch|nodeArch\\([^()]*\\))'), KIND = condition(NODE_KINDS, 'kind'), BUILD = condition(Object.keys(BUILDS), 'build');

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
/** A source's conditions on a build's name: [line numbers]. */
export const buildConditions = text => linesMatching(text, BUILD);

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
  assert.deepEqual([ARCHS, NODE_KINDS], [['avr', 'pic24', 'dspic33', 'pic32', 'pic16', 'rp2040', 'rp2350', 'esp32', 'nrf52', 'nrf52840', 'stm32', 'ra4m1', 'msp430'], ['fpga', 'mcu', 'terminal', 'circuit', 'design', 'broker']]);
  for (const line of ["if (b?.arch === 'avr') x();", "const pic = 'pic24' === board.arch;", "if (['rp2040', 'esp32'].includes(b.arch)) {}", 'x = arch !== `esp32`;', "nodeArch(n) === 'stm32'", "['rp2040', 'esp32'].includes(nodeArch(n))"]) {
    assert.deepEqual(archConditions(line), [1], line);
  }
  for (const line of ["if (n.kind === 'mcu') x();", "nodes.filter(n => n.kind !== 'terminal')", "if (['fpga', 'design'].includes(node.kind)) {}", "'broker' === x.kind"]) {
    assert.deepEqual(kindConditions(line), [1], line);
  }
  for (const line of ["const BOARD = { arch: 'avr' };", "// n.kind === 'mcu' in a comment", "addNode(s, { kind: 'mcu' })", "if (type === 'circuit') {}", "if (n.kind === nodeKind) {}"]) {
    assert.deepEqual([archConditions(line), kindConditions(line)], [[], []], line);
  }
});

test('#7899 the scan finds the conditions on a build\'s name, and not the names elsewhere', () => {
  for (const line of ["if (b?.build !== 'stm32') return;", "if (e.build === 'silinx') x();", "if (['stm32', 'ra4m1'].includes(b?.build)) {}", "'pic24-asm' === e.build"]) assert.deepEqual(buildConditions(line), [1], line);
  for (const line of ["return { ...e, build: 'uf2' };", "// e.build === 'xc16' in a comment", 'C_PROGRAMS[b.build]', "if (e.build) x();", "if (kind === 'stm32') {}"]) assert.deepEqual(buildConditions(line), [], line);
});

test('#7899 no build tested by its name, but those still listed', () => {
  ratchet(buildConditions, BUILD_ALLOWED, 'conditions on a build\'s name: ask a table by it instead (core/device-classes.js BUILDS, core/bench-plan.js C_PROGRAMS, server/bench-build-all.js FIRMWARE_BUILDS)');
});

test('#6051 no microcontroller architecture tested by its name, but those still listed', () => {
  ratchet(archConditions, ARCH_ALLOWED, 'conditions on a microcontroller\'s architecture: ask the board\'s or the architecture\'s description instead (core/bench-doc.js MCU_BOARDS)');
});

test('#6051 no System node kind tested by its name, but those still listed', () => {
  ratchet(kindConditions, KIND_ALLOWED, 'conditions on a node\'s kind: ask the node kind\'s description instead (core/bench-doc.js, core/bench-edit.js NODE_KIND_NAMES)');
});
