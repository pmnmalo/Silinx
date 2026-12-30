// The Explorer 16/32's examples with its dsPIC33 module (#11044): blinky, traffic, stopwatch, clock and lock, the PIC24's
// programs in C (examples/<name>-dspic33/dspic/), the LCD on this chip's parallel port. Each a single device project of its board
// alone, its bench checked with no warning; its C built by Silinx's XC16 with no error nor warning; then the PIC24 examples'
// own behaviour tests (test/explorer-examples-lib.mjs), the same LEDs and the same LCD at the same times.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { DspicNode, DspicExplorer1632 } from '../packages/silinx-pic24/src/dspic/index.js';
import { mcpTools } from './mcp-tools.js';
import { exampleBuild } from './xc16-example-build.mjs';
import { explorerExampleTests } from './explorer-examples-lib.mjs';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { boardType, processorBoardOf } from '../core/processor-board.js';
import { readBenchModel, isSystemFile } from '../core/bench-doc.js';
import { jtagWarning } from '../core/xc16-compile.js';
import { xc16Chip } from '../core/xc16-chip.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-dspic33-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle, { data: unlabelled });
let id = 0;
const NAMES = PROCESSOR_EXAMPLES.dspic33, BOARD = 'explorer-1632-dspic33', BENCH = 'bench/bench.circ.json';
const EX = (name) => path.join(ROOT, 'examples', name), base = (n) => n.replace(/-dspic33$/, '');
const text = (n, f) => fs.readFileSync(path.join(EX(n), f), 'utf8');
async function made(example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example });
  return { name, sys: 'bench.circ.json' };
}

test('#11044 each example: a single device project of its board alone, its program\'s files, no .hex shipped; its board\'s two files the same in the five', () => {
  assert.deepEqual(NAMES, ['blinky-dspic33', 'traffic-dspic33', 'stopwatch-dspic33', 'clock-dspic33', 'lock-dspic33']);
  for (const n of NAMES) {
    const pj = withBenchDevices(JSON.parse(text(n, 'silinx.json')), text(n, BENCH));
    assert.deepEqual([pj.name, oneDevice(pj), processorBoardOf(pj), boardType(pj.board), pj.top, pj.constraints], [n, true, BOARD, 'dspic33', '', null], n);
    const { system } = readBenchModel(text(n, BENCH), { path: 'bench.circ.json' });
    assert.deepEqual([fs.readdirSync(EX(n)).filter(isSystemFile), system.name, system.links, system.nodes.map((x) => [x.id, x.kind, x.board, x.firmware])],
      [[], n.replace(/-/g, '_'), [], [['dspic', 'mcu', BOARD, `dspic/build/${base(n)}.hex`], ['bench', 'circuit', undefined, undefined]]], n);
    assert.deepEqual(fs.readdirSync(path.join(EX(n), 'dspic')).sort(), [`${base(n)}.c`, 'explorer.c', 'explorer.h'].sort(), n);
    for (const f of ['explorer.c', 'explorer.h']) assert.equal(text(n, `dspic/${f}`), text(NAMES[0], `dspic/${f}`), `${n}: ${f}`);
  }
});

test('#11044 each example\'s bench checked by the MCP: one device, no error, no warning', async () => {
  for (const n of NAMES) {
    const p = await made(n), c = await ok('check_drawing', { project: p.name, file: p.sys });
    assert.deepEqual([c.text.split('\n')[0], c.data.errors, c.data.warnings], [`Bench ${n.replace(/-/g, '_')}: 1 device, 0 cables`, [], []], n);
  }
});

test('#11044 each example\'s C built by Silinx\'s XC16: no error, no warning; its .hex in this chip\'s flash, the JTAG port and the watchdog off, its FRC', { timeout: 300000 }, async () => {
  const chip = await xc16Chip(BOARD);
  for (const n of NAMES) {
    const built = await exampleBuild(path.join(EX(n), 'dspic'));
    assert.deepEqual([built.code, built.log, typeof built.hex], [0, '', 'string'], n);
    const parsed = chip.parse(built.hex), config = chip.config(parsed);
    assert.deepEqual([parsed.warnings, config.jtag, config.watchdog, config.oscillator.source, config.oscillator.fcy], [[], false, 'software', 'FRC', 3.685e6], n);
    assert.equal(jtagWarning('dspic', config, [{ path: `${base(n)}.c`, text: text(n, `dspic/${base(n)}.c`) }]), null, n);
  }
});

// (Microchip's XC16 lets the stack grow above 0x7FFF and warns where a local array's address is taken, by its index too: "may require an
// extended pointer"; seen with XC16 v2.10 itself, which @silinx/xc16 does not repeat)
test('#11731 no example\'s C has a local array, whose address Microchip\'s XC16 warns of on this chip', () => {
  const LOCAL = /^[ \t]+(?!static\b|return\b|extern\b)(?:const |volatile |unsigned |signed )*\w+ \*?\w+\[[^\]]*\](?: *=[^;]*)?;/m;
  assert.match('void f(void) {\n    char d[5];\n}\n', LOCAL);
  assert.doesNotMatch('static char d[5];\nvoid f(void) {\n    static const char e[2] = "a";\n    return d[1];\n}\n', LOCAL);
  for (const n of NAMES) for (const f of fs.readdirSync(path.join(EX(n), 'dspic')).filter((x) => x.endsWith('.c'))) assert.doesNotMatch(text(n, `dspic/${f}`), LOCAL, `${n}: ${f}`);
});

// the LCD's R/W is on PMRD and its E on PMWR (DS70616G, registers 28-1 and 28-2): Master Mode 1, both strobes enabled, active high
test('#11227 the examples\' parallel port drives a real LCD: Master Mode 1, its R/W and its E active high', () => {
  for (const n of NAMES) {
    const value = (r) => Number(new RegExp(`^ *${r} = (0x[0-9a-f]+);`, 'm').exec(text(n, 'dspic/explorer.c'))[1]);
    assert.deepEqual([(value('PMMODE') >> 8) & 3, value('PMCON') & 0x8303, value('PMAEN') & 1], [3, 0x8303, 1], n);
  }
});

explorerExampleTests({ issue: '#11044', suffix: 'dspic33', id: 'dspic', Node: DspicNode, Board: DspicExplorer1632, made, ok });
