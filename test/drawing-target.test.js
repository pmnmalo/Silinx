// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing's missing target made (#7708, the maintainer's, seen on uart-fpga-pic24's pic node): a CPU node's drawing whose C
// the user deleted (the MCP's delete_file, the Files view, the disk) keeps it deleted as the project is read, and gets it
// again in the check before every flow (checkDrawings' make: the MCP's Check Bench, check_syntax…), said; the MCP's
// make_target makes it on demand, as the interface's badge click: made when missing, made again when it exists, a file
// changed by hand kept in a version first (#7647); refused, said why, with errors or a file in its way. An FPGA's HDL by
// make_target alike; the flows' check makes a CPU node's code only (an FPGA's as before, #231).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { ROOT } from './reactive-lib.mjs';
import { cacheState } from '../core/hdl-cache.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-drawing-target-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const TRAFFIC = (() => { const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8')); delete m.generatedFile; return m; })();
const has = async (name, f) => (await P.fileTree(name)).includes(f);

test('#7708 a CPU node\'s drawing\'s C gone: made again by the check before a flow (Check Bench), said; and by make_target', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pic24', name: 'T1' });
  await ok('write_file', { project: 'T1', path: 'pic/fsm.fsm.json', text: JSON.stringify({ ...TRAFFIC, name: 'fsm' }, null, 2) });
  assert.ok(await has('T1', 'pic/fsm.c'));
  // (deleted by the user, delete_file: not made again as the project is read; the check before Check Bench makes it again,
  // its line said)
  await ok('delete_file', { project: 'T1', path: 'pic/fsm.c' });
  await ok('project_info', { project: 'T1' });
  assert.equal(await has('T1', 'pic/fsm.c'), false, 'left deleted');
  const { adoptDrawing } = await import('../server/drawing-sync.js');
  assert.equal(await adoptDrawing(P, 'T1', 'pic/fsm.fsm.json'), null, 'not made as the project opens');
  const c = await call('check_drawing', { project: 'T1', file: 'bench.circ.json' });
  assert.match(c.text, /^pic\/fsm\.c generated from pic\/fsm\.fsm\.json$/m);
  assert.ok(await has('T1', 'pic/fsm.c'));
  assert.equal(await cacheState(await P.readFile('T1', 'pic/fsm.c'), JSON.parse(await P.readFile('T1', 'pic/fsm.fsm.json'))), 'fresh');
  // (make_target: gone, made; there, the drawing's already)
  await P.deleteFile('T1', 'pic/fsm.c');
  const m = await ok('make_target', { project: 'T1', file: 'pic/fsm.fsm.json' });
  assert.equal(m.text.split('\n')[0], 'pic/fsm.c generated from pic/fsm.fsm.json');
  assert.deepEqual([m.data.target, m.data.written], ['pic/fsm.c', true]);
  const again = await ok('make_target', { project: 'T1', file: 'pic/fsm.fsm.json' });
  assert.equal(again.text, 'pic/fsm.c is pic/fsm.fsm.json\'s already');
  // (changed by hand: kept in a version, made again, said, #7647)
  await P.writeFile('T1', 'pic/fsm.c', `// mine\n${await P.readFile('T1', 'pic/fsm.c')}`);
  const h = await ok('make_target', { project: 'T1', file: 'pic/fsm.fsm.json' });
  assert.match(h.text, /^WARNING: pic\/fsm\.c was changed outside Silinx: made again from pic\/fsm\.fsm\.json, the drawing being its source; the changed file is kept in version \d+/);
  assert.doesNotMatch(await P.readFile('T1', 'pic/fsm.c'), /mine/);
});

// #7842: an STM32's and an MSP430's drawing has its C (it was "not made yet"): written as the drawing is, made again by
// make_target when gone, with no warning; the pins of its node's board (the Nucleo's B1 and LD2, the LaunchPad's S1 and D1)
test('#7842 an STM32 node\'s and an MSP430 node\'s drawing: its C made, by make_target too, no warning', async () => {
  for (const [example, id, init] of [['traffic-nucleo', 'nucleo', '  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOBEN | RCC_AHB1ENR_GPIOCEN;   // the ports\' clocks'],
    ['traffic-bluepill', 'bluepill', '  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_IOPCEN;   // the ports\' clocks'],
    ['traffic-g2et', 'g2et', '  P1DIR &= ~BIT3;   // P1.3 an input'], ['traffic-fr2433', 'fr2433', '  PM5CTL0 &= ~LOCKLPM5;   // the pins\' settings on']]) {
    const pj = `T7842_${id}`;
    await ok('new_project_from_example', { example, name: pj });
    const w = await ok('write_file', { project: pj, path: `${id}/fsm.fsm.json`, text: JSON.stringify({ ...TRAFFIC, name: 'fsm' }, null, 2) });
    assert.doesNotMatch(w.text, /WARNING|not made/, w.text);
    assert.ok((await P.readFile(pj, `${id}/fsm.c`)).split('\n').includes(init), `${example}: ${init}`);
    await P.deleteFile(pj, `${id}/fsm.c`);
    const m = await ok('make_target', { project: pj, file: `${id}/fsm.fsm.json` });
    assert.deepEqual([m.text, m.data.target, m.data.warnings], [`${id}/fsm.c generated from ${id}/fsm.fsm.json`, `${id}/fsm.c`, []], example);
    assert.match(await P.readFile(pj, `${id}/fsm.c`), /^void fsm_tick\(void\) \{$/m);
  }
});

test('#7708 make_target\'s refusals: a drawing with errors, a file of its name in its way, not a drawing', async () => {
  await ok('new_project_from_example', { example: 'uart-fpga-pic24', name: 'T2' });
  // (an empty state diagram has its C, #7839: an ASM chart with a box but no state has errors)
  const n0 = await ok('new_source', { project: 'T2', type: 'fsm', name: 'empty', node: 'pic' });
  assert.equal(n0.text, "Created Finite State Machine (FSM) 'pic/empty.fsm.json'.\npic/empty.c generated from pic/empty.fsm.json");
  assert.ok(await has('T2', 'pic/empty.c'));
  await ok('write_file', { project: 'T2', path: 'pic/bad.asm.json', text: JSON.stringify({ name: 'bad', inputs: [{ name: 'x', width: 1 }], nodes: [{ id: 'd1', type: 'decision', cond: 'x', x: 0, y: 0 }], edges: [] }, null, 2) });
  const e = await call('make_target', { project: 'T2', file: 'pic/bad.asm.json' });
  assert.deepEqual([e.isError, e.text], [true, "make_target: pic/bad.asm.json: its target not made: it has errors: The chart has no states; No initial (reset) state selected; Decision 'x' has no exits (needs a 1 and a 0 branch)"]);
  await ok('write_file', { project: 'T2', path: 'pic/way.c', text: 'int x;\n' });
  await ok('write_file', { project: 'T2', path: 'pic/way.fsm.json', text: JSON.stringify({ ...TRAFFIC, name: 'way', generatedFile: 'pic/gone.c' }, null, 2) });
  const w = await call('make_target', { project: 'T2', file: 'pic/way.fsm.json' });
  assert.deepEqual([w.isError, w.text], [true, 'make_target: WARNING: pic/way.fsm.json has no C file: pic/way.c exists already']);
  assert.equal(await P.readFile('T2', 'pic/way.c'), 'int x;\n', 'not overwritten');
  const n = await call('make_target', { project: 'T2', file: 'pic/lcd_uart.asm' });
  assert.equal(n.isError, true);
  assert.match(n.text, /pic\/lcd_uart\.asm has no target to make/);
});

test('#7708 an FPGA drawing\'s HDL gone: make_target makes it; check_syntax\'s check leaves it as before (#231: the interface makes it as it reads the project)', async () => {
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'T3' });
  const hdl = JSON.parse(await P.readFile('T3', 'basys2/src/gates.sch.json')).generatedFile;
  assert.equal(hdl, 'basys2/src/gates.vhd');
  await P.deleteFile('T3', hdl);
  const m = await ok('make_target', { project: 'T3', file: 'basys2/src/gates.sch.json' });
  assert.match(m.text, /^basys2\/src\/gates\.vhd generated from basys2\/src\/gates\.sch\.json/);
  assert.ok(await has('T3', hdl));
  await P.deleteFile('T3', hdl);
  const c = await ok('check_syntax', { project: 'T3' });
  assert.doesNotMatch(c.text, /generated from/);
  assert.equal(await has('T3', hdl), false);
});
