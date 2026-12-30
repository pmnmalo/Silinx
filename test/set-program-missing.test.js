// A device whose program, set as its top, is not in its folder (#11753: renamed or deleted outside Silinx, a pull) is neither
// built, run nor programmed, and says which one is missing; no other program of the folder takes its place. A device that
// never had one set finds its program as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nodeAssembly, nodeSketch } from '../core/avr-compile.js';
import { nodePic24Assembly } from '../core/pic24-asm-program.js';
import { buildTarget, nodeProgramOf } from '../core/device-program-build.js';
import { buildPythonNode } from '../core/python-build.js';
import { missingProgram } from '../core/bench-layout.js';
import { buildRecord, firmwareFirst, nodePic32, planLine, programRefusal, runRefusal, systemBuildPlan } from '../core/bench-plan.js';
import { buildByPlan, chosenBuilds } from '../core/bench-build-all.js';

const uno = (firmware = null) => ({ id: 'ua', kind: 'mcu', board: 'arduino-uno', firmware, interfaces: [] });
const pico = (firmware, more = {}) => ({ id: 'p', kind: 'mcu', board: 'pico', firmware, interfaces: [], ...more });
const plan = (n, files, more = {}) => systemBuildPlan({ nodes: [n] }, { files, ...more });
const OTHER = "its program 'other' is not in its folder ua/ (its firmware is ua/build/other.hex): put it back, or set another program as its top";
const SET = 'ua/build/other.hex';

test('#11753 the program set as a device\'s top not there: refused with its name, no other in its place (assembly, a sketch, a PIC24\'s, Python)', async () => {
  assert.deepEqual(nodeAssembly(uno(SET), ['ua/src/main.asm']), { error: `ua: ${OTHER}`, missing: true });
  assert.deepEqual(nodeSketch(uno(SET), ['ua/main.ino', 'ua/other.cpp']), { error: `ua: ${OTHER}`, missing: true });
  const pic = { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/build/other.hex' };
  assert.match(nodePic24Assembly(pic, ['pic/main.s']).error, /^pic: its program 'other' is not in its folder pic\/ /);
  for (const f of ['ua/main.asm', 'ua/main.ino']) assert.deepEqual(nodeProgramOf(uno(SET), [f]), { error: `ua: ${OTHER}` });
  const PY = "p: its program 'p/blink.py' is not in its folder p/: put it back, or set another program as its top";
  assert.deepEqual(await buildPythonNode(pico('p/blink.py'), ['p/main.py'], async () => '', async () => []), { ok: false, lines: [`ERROR: ${PY}`], errors: 1, warnings: 0, error: PY });
  assert.equal(missingProgram(pico('p/blink.py'), ['p/main.py']), PY);
});

test('#11753 the one set there, and a device that never had one set: found as before', () => {
  assert.deepEqual(nodeAssembly(uno(SET), ['ua/main.asm', 'ua/src/other.asm']), { main: 'ua/src/other.asm', hex: SET });
  assert.equal(nodeSketch(uno(SET), ['ua/main.ino', 'ua/other.ino']).main, 'ua/other.ino');
  // (none set; the build's default; a .hex kept beside the sources or elsewhere)
  for (const fw of [null, 'ua/build/ua.hex', 'ua/other.hex', 'given/other.hex']) {
    assert.equal(nodeAssembly(uno(fw), ['ua/main.asm']).main, 'ua/main.asm', String(fw));
    assert.equal(nodeSketch(uno(fw), ['ua/main.ino']).main, 'ua/main.ino', String(fw));
  }
  // (a micro:bit's .hex is every .py of its folder)
  assert.equal(missingProgram({ id: 'm', board: 'microbit-v2', firmware: 'm/build/other.hex' }, ['m/main.py']), null);
  // (a C program is every source of its folder: its firmware's name chooses none)
  const n = { id: 'nu', kind: 'mcu', board: 'nucleo-f401re', firmware: 'nu/build/main.hex' };
  assert.equal(nodeProgramOf(n, ['nu/app.c']).kind, 'stm32');
  // (a PIC32's too, #11103: built, not refused, with its folder's every source; its plan the same)
  const p32 = { id: 'pic32', kind: 'mcu', board: 'explorer-1632-pic32', firmware: 'pic32/build/main.hex' }, its = ['pic32/app.c', 'pic32/lcd.c'];
  assert.deepEqual(nodePic32(p32, its), { device: 'pic32mx360f512l', sources: its, hex: 'pic32/build/main.hex' });
  const [e] = plan(p32, its).nodes;
  assert.deepEqual([e.build, e.sources, e.image, e.state, e.missing], ['pic32', its, 'pic32/build/main.hex', 'not built', undefined]);
  assert.equal(nodeProgramOf(uno(SET), ['ua/notes.txt']), null);
});

test('#11753 a sketch beside the assembly program set as the top (a new project\'s starter): the sketch, as before; that program gone, refused', () => {
  const files = ['ua/main.ino', 'ua/other.asm'];
  for (const fw of [SET, null, 'ua/build/main.hex']) assert.equal(nodeProgramOf(uno(fw), files).prog.main, 'ua/main.ino', String(fw));
  assert.equal(nodeAssembly(uno(SET), files), null);
  assert.match(nodeProgramOf(uno('ua/build/gone.hex'), files).error, /^ua: its program 'gone' /);
});

test('#11753 a firmware made outside Silinx, no program of its name: its own Build makes another, as before', async () => {
  const files = ['ua/given.hex', 'ua/main.asm'];
  const r = await buildTarget(uno('ua/given.hex'), files, async () => { throw new Error('none'); });
  assert.deepEqual([r.node.firmware, r.left], ['ua/build/main.hex', 'ua/given.hex']);
});

test('#11753 the plan: not buildable whatever the earlier .hex; Program, a run and Build All refuse it by its name', async () => {
  const files = ['ua/main.asm', SET], hashes = { 'ua/main.asm': 'h' };
  const records = { ua: buildRecord(uno(SET), ['ua/other.asm'], { 'ua/other.asm': 'h' }) };
  const p = plan(uno(SET), files, { hashes, records }), [e] = p.nodes;
  assert.deepEqual([e.state, e.build, e.image, e.reason, e.missing], ['not buildable', null, null, OTHER, OTHER]);
  assert.equal(planLine(e), `ua: not buildable (${OTHER})`);
  assert.equal(programRefusal({ ...e, programmer: 'avrdude' }), `it cannot be programmed: ${OTHER}`);
  assert.deepEqual([runRefusal(p), runRefusal(p, ['ua']), runRefusal(p, ['ub'])], [`ua: ${OTHER}`, `ua: ${OTHER}`, null]);
  assert.deepEqual(firmwareFirst(p), []);
  assert.equal(runRefusal(plan(uno('ua/build/main.hex'), files)), null);
  assert.equal(plan(pico('p/blink.py'), ['p/main.py']).nodes[0].missing, "its program 'p/blink.py' is not in its folder p/: put it back, or set another program as its top");
  const log = [];
  await assert.rejects(buildByPlan(p, chosenBuilds(p, 'w', '*').chosen, { log: l => log.push(l), build: () => assert.fail('built') }), /the device\(s\) ua failed/);
  assert.deepEqual(log.slice(-2), [`ERROR: ua: ${OTHER}`, 'Build: 0 device(s) built, 1 failed (ua), 0 left as they were.']);
  assert.equal(chosenBuilds(p, 'w', 'ua').error, `ua: nothing to build: not buildable (${OTHER})`);
});
