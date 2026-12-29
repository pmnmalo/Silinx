// The Explorer 16/32's examples with its PIC32 module (#11103): blinky, traffic, stopwatch, clock and lock, the dsPIC33's
// programs in C (examples/<name>-pic32/pic32/) on this chip's registers. Each a single device project of its board alone, its
// bench checked with no warning; its C built by @silinx/mips-gcc and by the MCP's Build with no error nor warning, one of them
// graded; then the PIC24 examples' own behaviour tests (test/explorer-examples-lib.mjs), the same LEDs and the same LCD at the
// same times.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { Pic32Node, Pic32Explorer1632 } from '../packages/silinx-pic24/src/pic32/index.js';
import { mcpTools } from './mcp-tools.js';
import { exampleBuild, told } from './mips-gcc-lib.mjs';
import { gradeSubmission } from '../server/grade.js';
import { explorerExampleTests } from './explorer-examples-lib.mjs';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { boardType, processorBoardOf } from '../core/processor-board.js';
import { readBenchModel, isSystemFile } from '../core/bench-doc.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-pic32-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle, { data: unlabelled });
let id = 0;
const NAMES = PROCESSOR_EXAMPLES.pic32, BOARD = 'explorer-1632-pic32', BENCH = 'bench/bench.circ.json';
const EX = (name) => path.join(ROOT, 'examples', name), base = (n) => n.replace(/-pic32$/, '');
const text = (n, f) => fs.readFileSync(path.join(EX(n), f), 'utf8');
async function made(example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example });
  return { name, sys: 'bench.circ.json' };
}

test('#11103 each example: a single device project of its board alone, its program\'s files, no .hex shipped; its board\'s two files the same in the five', () => {
  assert.deepEqual(NAMES, ['blinky-pic32', 'traffic-pic32', 'stopwatch-pic32', 'clock-pic32', 'lock-pic32']);
  for (const n of NAMES) {
    const pj = withBenchDevices(JSON.parse(text(n, 'silinx.json')), text(n, BENCH));
    assert.deepEqual([pj.name, oneDevice(pj), processorBoardOf(pj), boardType(pj.board), pj.top, pj.constraints], [n, true, BOARD, 'pic32', '', null], n);
    const { system } = readBenchModel(text(n, BENCH), { path: 'bench.circ.json' });
    assert.deepEqual([fs.readdirSync(EX(n)).filter(isSystemFile), system.name, system.links, system.nodes.map((x) => [x.id, x.kind, x.board, x.firmware])],
      [[], n.replace(/-/g, '_'), [], [['pic32', 'mcu', BOARD, `pic32/build/${base(n)}.hex`], ['bench', 'circuit', undefined, undefined]]], n);
    assert.deepEqual(fs.readdirSync(path.join(EX(n), 'pic32')).sort(), [`${base(n)}.c`, 'explorer.c', 'explorer.h'].sort(), n);
    for (const f of ['explorer.c', 'explorer.h']) assert.equal(text(n, `pic32/${f}`), text(NAMES[0], `pic32/${f}`), `${n}: ${f}`);
  }
});

test('#11103 each example\'s bench checked by the MCP: one device, no error, no warning', async () => {
  for (const n of NAMES) {
    const p = await made(n), c = await ok('check_drawing', { project: p.name, file: p.sys });
    assert.deepEqual([c.text.split('\n')[0], c.data.errors, c.data.warnings], [`Bench ${n.replace(/-/g, '_')}: 1 device, 0 cables`, [], []], n);
  }
});

test('#11103 each example\'s C built by @silinx/mips-gcc: no error, no warning; the emulator says nothing of its .hex; its clock 8 MHz', { timeout: 300000 }, async () => {
  for (const n of NAMES) {
    const built = await exampleBuild(path.join(EX(n), 'pic32'));
    assert.deepEqual([built.ok, told(built.lines), built.errors, built.warnings], [true, [], 0, 0], `${n}\n${built.lines.join('\n')}`);
    const node = new Pic32Node({ hex: built.hex });
    node.run(50e9);
    assert.deepEqual([node.messages().filter((m) => m.kind !== 'info'), Math.round(1e12 / node.spans[0].ps)], [[], 8e6], n);
  }
});

test('#11103 each example built by the MCP\'s Build: its program\'s .hex, no error, no warning', { timeout: 300000 }, async () => {
  for (const n of NAMES) {
    const p = await made(n), r = await ok('run_process', { project: p.name, process: 'build', node: 'pic32' });
    assert.deepEqual([told(r.text.split('\n')), r.text.includes(`pic32: its firmware pic32/build/${base(n)}.hex, `)], [[], true], `${n}\n${r.text}`);
  }
});

test('#11103 blinky-pic32 graded, right and wrong: the knight rider\'s light on RA0 (D3), then on RA1 (D4); no message, no warning', { timeout: 300000 }, async () => {
  const EXAMPLE = 'blinky-pic32', at = (ms, pin, value) => ({ pin, value, at_ms: ms });
  const run = (name, expect) => ({ id: name, visible: true, points: 10, kind: 'run', ms: 500, expect });
  const ex = { silinxExercise: 1, id: 'lamp', title: 'Lamp', program: { board: BOARD }, tests: [
    run('right', [at(100, 'RA0', 1), at(100, 'RA1', 0), at(400, 'RA0', 0), at(400, 'RA1', 1)]), run('wrong', [at(400, 'RA0', 1)])] };
  const files = new Map([BENCH, ...['blinky.c', 'explorer.c', 'explorer.h'].map((f) => `pic32/${f}`)].map((f) => [f, text(EXAMPLE, f)]));
  const r = await gradeSubmission(ex, { name: 's', project: JSON.parse(text(EXAMPLE, 'silinx.json')), files });
  assert.deepEqual([r.verdict, r.design.messages, r.design.warnings, r.tests.map((t) => [t.verdict, ...t.messages])],
    ['WA', [], [], [['AC'], ['WA', 'at 400 ms: RA0 is 0, expected 1']]]);
});

explorerExampleTests({ issue: '#11103', suffix: 'pic32', id: 'pic32', Node: Pic32Node, Board: Pic32Explorer1632, made, ok, build: exampleBuild });
