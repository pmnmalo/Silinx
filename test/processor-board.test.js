// A single device project for a processor board alone (#5756, roadmap #5753: core/processor-board.js): for each processor board its
// silinx.json (a System of its one node with its board named), its bench holding its board alone (no System document,
// #7735: a single device, its bench's, #7925 A3) and its starter files, its language the preferences' default (#7192); the
// AVR starter's .hex its .asm assembled, run on the AVR node: its LED L (D13) toggled every ~4 million cycles; a System's
// bench holding its Arduino alone a single device of that board (no Change Mode since #7925 A3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processorProject, processorProjectText, processorBoardOf, processorNodeOf, isMultiDevice, AVR_BLINK_HEX, PROCESSOR_BOARDS } from '../core/processor-board.js';
import { ON_BENCH, oneDevice, systemOnBench } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { mcuBoard, readBenchModel, BENCH_PATH, FOLDER_BENCH_PATH } from '../core/bench-doc.js';
import { migrateToBench } from '../core/bench-migrate.js';
import { projectDeviceInfo } from '../core/project-device-info.js';
import { newProjectJson } from '../core/project-defaults.js';
import { AvrNode, loadAvr8js, CYCLE_PS } from '../core/bench-sim-avr.js';
import { avrAssemble, intelHex } from './avr-asm.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fresh = name => newProjectJson(name);

test('#9168 no processor board\'s starter names the retired Emulate Node: each C one says Try it', () => {
  for (const b of PROCESSOR_BOARDS) {
    const r = processorProject(fresh('p'), b.id);
    for (const w of r.writes.filter(w => !/\.json$/.test(w.path))) {
      assert.doesNotMatch(w.text, /Emulate Node|emulate it/, `${b.id}: ${w.path}`);
      // (a PICDEM 2 Plus's: tried on its board; Silinx programs none, #5506)
      if (b.arch === 'pic16') assert.match(w.text, /then try it on its board\n \* \(Try it\)\. \*\//);
      // (a dsPIC33's or a PIC32's: Silinx programs neither, #5506)
      else if (['dspic33', 'pic32'].includes(b.arch)) assert.match(w.text, /then try it on its board \(Try it\)\. \*\//);
      else if (/\.c$/.test(w.path)) assert.match(w.text, mcuBoard(b.id).build === 'ra4m1' ? /then try it on its board \(Try it\)\. \*\// : /then try it on its board \(Try it\) or program the board\. \*\//, `${b.id}: ${w.path}`);
    }
  }
});

test('#5756 each processor board\'s project: a System of its one node (its bench\'s, #7735), its board named, a single device; its starter', () => {
  const made = PROCESSOR_BOARDS.map(b => {
    const r = processorProject(fresh('p'), b.id);
    assert.equal(r.error, undefined, b.id);
    const sys = readBenchModel(r.writes[0].text, { path: BENCH_PATH }).system;
    return [b.id, oneDevice(r.project), processorBoardOf(r.project), r.node, r.firmware, r.writes.map(w => w.path), sys.nodes.filter(n => n.kind === 'mcu').map(n => [n.id, n.kind, n.board, n.firmware]), sys.links.length];
  });
  assert.deepEqual(made, [
    ['arduino-uno', true, 'arduino-uno', 'uno', 'uno/build/blink.hex', ['bench.circ.json', 'uno/blink.asm'], [['uno', 'mcu', 'arduino-uno', 'uno/build/blink.hex']], 0],
    ['arduino-nano', true, 'arduino-nano', 'nano', 'nano/build/blink.hex', ['bench.circ.json', 'nano/blink.asm'], [['nano', 'mcu', 'arduino-nano', 'nano/build/blink.hex']], 0],
    ['arduino-pro-mini', true, 'arduino-pro-mini', 'mini', 'mini/build/blink.hex', ['bench.circ.json', 'mini/blink.asm'], [['mini', 'mcu', 'arduino-pro-mini', 'mini/build/blink.hex']], 0],
    ['arduino-pro-mini-3v3', true, 'arduino-pro-mini-3v3', 'mini', 'mini/build/blink.hex', ['bench.circ.json', 'mini/blink.asm'], [['mini', 'mcu', 'arduino-pro-mini-3v3', 'mini/build/blink.hex']], 0],
    ['arduino-mega', true, 'arduino-mega', 'mega', 'mega/build/blink.hex', ['bench.circ.json', 'mega/blink.asm'], [['mega', 'mcu', 'arduino-mega', 'mega/build/blink.hex']], 0],
    ['arduino-leonardo', true, 'arduino-leonardo', 'leonardo', 'leonardo/build/blink.hex', ['bench.circ.json', 'leonardo/blink.asm'], [['leonardo', 'mcu', 'arduino-leonardo', 'leonardo/build/blink.hex']], 0],
    ['pro-micro', true, 'pro-micro', 'micro', 'micro/build/blink.hex', ['bench.circ.json', 'micro/blink.asm'], [['micro', 'mcu', 'pro-micro', 'micro/build/blink.hex']], 0],
    ['pro-micro-3v3', true, 'pro-micro-3v3', 'micro', 'micro/build/blink.hex', ['bench.circ.json', 'micro/blink.asm'], [['micro', 'mcu', 'pro-micro-3v3', 'micro/build/blink.hex']], 0],
    ['explorer-1632', true, 'explorer-1632', 'pic', 'pic/build/pic.hex', ['bench.circ.json', 'pic/main.c'], [['pic', 'mcu', 'explorer-1632', 'pic/build/pic.hex']], 0],
    ['explorer-1632-dspic33', true, 'explorer-1632-dspic33', 'dspic', 'dspic/build/dspic.hex', ['bench.circ.json', 'dspic/main.c'], [['dspic', 'mcu', 'explorer-1632-dspic33', 'dspic/build/dspic.hex']], 0],
    ['explorer-1632-pic32', true, 'explorer-1632-pic32', 'pic32', null, ['bench.circ.json', 'pic32/main.c'], [['pic32', 'mcu', 'explorer-1632-pic32', null]], 0],
    ['picdem2plus', true, 'picdem2plus', 'pic16', 'pic16/build/pic16.hex', ['bench.circ.json', 'pic16/main.c'], [['pic16', 'mcu', 'picdem2plus', 'pic16/build/pic16.hex']], 0],
    ['picdem4', true, 'picdem4', 'picdem4', 'picdem4/build/picdem4.hex', ['bench.circ.json', 'picdem4/main.c'], [['picdem4', 'mcu', 'picdem4', 'picdem4/build/picdem4.hex']], 0],
    ['pico', true, 'pico', 'pico', 'pico/main.py', ['bench.circ.json', 'pico/main.py'], [['pico', 'mcu', 'pico', 'pico/main.py']], 0],
    ['pico-w', true, 'pico-w', 'picow', 'picow/main.py', ['bench.circ.json', 'picow/main.py'], [['picow', 'mcu', 'pico-w', 'picow/main.py']], 0],
    ['pico2', true, 'pico2', 'pico2', 'pico2/main.py', ['bench.circ.json', 'pico2/main.py'], [['pico2', 'mcu', 'pico2', 'pico2/main.py']], 0],
    ['pico2-w', true, 'pico2-w', 'pico2w', 'pico2w/main.py', ['bench.circ.json', 'pico2w/main.py'], [['pico2w', 'mcu', 'pico2-w', 'pico2w/main.py']], 0],
    ['esp32-devkitc', true, 'esp32-devkitc', 'esp32', 'esp32/main.py', ['bench.circ.json', 'esp32/main.py'], [['esp32', 'mcu', 'esp32-devkitc', 'esp32/main.py']], 0],
    ['esp32-devkit-v1', true, 'esp32-devkit-v1', 'devkitv1', 'devkitv1/main.py', ['bench.circ.json', 'devkitv1/main.py'], [['devkitv1', 'mcu', 'esp32-devkit-v1', 'devkitv1/main.py']], 0],
    ['esp32-c3-devkitm', true, 'esp32-c3-devkitm', 'esp32c3', 'esp32c3/main.py', ['bench.circ.json', 'esp32c3/main.py'], [['esp32c3', 'mcu', 'esp32-c3-devkitm', 'esp32c3/main.py']], 0],
    ['esp32-s3-devkitc', true, 'esp32-s3-devkitc', 'esp32s3', 'esp32s3/main.py', ['bench.circ.json', 'esp32s3/main.py'], [['esp32s3', 'mcu', 'esp32-s3-devkitc', 'esp32s3/main.py']], 0],
    ['xiao-esp32c3', true, 'xiao-esp32c3', 'xiaoc3', 'xiaoc3/main.py', ['bench.circ.json', 'xiaoc3/main.py'], [['xiaoc3', 'mcu', 'xiao-esp32c3', 'xiaoc3/main.py']], 0],
    ['xiao-esp32s3', true, 'xiao-esp32s3', 'xiaos3', 'xiaos3/main.py', ['bench.circ.json', 'xiaos3/main.py'], [['xiaos3', 'mcu', 'xiao-esp32s3', 'xiaos3/main.py']], 0],
    ['esp32c3-supermini', true, 'esp32c3-supermini', 'supermini', 'supermini/main.py', ['bench.circ.json', 'supermini/main.py'], [['supermini', 'mcu', 'esp32c3-supermini', 'supermini/main.py']], 0],
    ['nano-esp32', true, 'nano-esp32', 'nanoesp32', 'nanoesp32/main.py', ['bench.circ.json', 'nanoesp32/main.py'], [['nanoesp32', 'mcu', 'nano-esp32', 'nanoesp32/main.py']], 0],
    ['d1-mini', true, 'd1-mini', 'd1mini', 'd1mini/main.py', ['bench.circ.json', 'd1mini/main.py'], [['d1mini', 'mcu', 'd1-mini', 'd1mini/main.py']], 0],
    ['nodemcu-v1', true, 'nodemcu-v1', 'nodemcu', 'nodemcu/main.py', ['bench.circ.json', 'nodemcu/main.py'], [['nodemcu', 'mcu', 'nodemcu-v1', 'nodemcu/main.py']], 0],
    ['microbit-v2', true, 'microbit-v2', 'microbit', 'microbit/main.py', ['bench.circ.json', 'microbit/main.py'], [['microbit', 'mcu', 'microbit-v2', 'microbit/main.py']], 0],
    ['nano-33-ble', true, 'nano-33-ble', 'nano33ble', 'nano33ble/main.py', ['bench.circ.json', 'nano33ble/main.py'], [['nano33ble', 'mcu', 'nano-33-ble', 'nano33ble/main.py']], 0],
    ['nucleo-f401re', true, 'nucleo-f401re', 'nucleo', 'nucleo/build/nucleo.hex', ['bench.circ.json', 'nucleo/main.c'], [['nucleo', 'mcu', 'nucleo-f401re', 'nucleo/build/nucleo.hex']], 0],
    ['nucleo-f446re', true, 'nucleo-f446re', 'nucleof446', 'nucleof446/build/nucleof446.hex', ['bench.circ.json', 'nucleof446/main.c'], [['nucleof446', 'mcu', 'nucleo-f446re', 'nucleof446/build/nucleof446.hex']], 0],
    ['bluepill', true, 'bluepill', 'bluepill', 'bluepill/build/bluepill.hex', ['bench.circ.json', 'bluepill/main.c'], [['bluepill', 'mcu', 'bluepill', 'bluepill/build/bluepill.hex']], 0],
    ['blackpill', true, 'blackpill', 'blackpill', 'blackpill/build/blackpill.hex', ['bench.circ.json', 'blackpill/main.c'], [['blackpill', 'mcu', 'blackpill', 'blackpill/build/blackpill.hex']], 0],
    ['uno-r4-minima', true, 'uno-r4-minima', 'unor4', 'unor4/build/unor4.hex', ['bench.circ.json', 'unor4/main.c'], [['unor4', 'mcu', 'uno-r4-minima', 'unor4/build/unor4.hex']], 0],
    ['uno-r4-wifi', true, 'uno-r4-wifi', 'unor4wifi', 'unor4wifi/build/unor4wifi.hex', ['bench.circ.json', 'unor4wifi/main.c'], [['unor4wifi', 'mcu', 'uno-r4-wifi', 'unor4wifi/build/unor4wifi.hex']], 0],
    ['msp-exp430g2et', true, 'msp-exp430g2et', 'g2et', 'g2et/build/g2et.hex', ['bench.circ.json', 'g2et/main.c'], [['g2et', 'mcu', 'msp-exp430g2et', 'g2et/build/g2et.hex']], 0],
    ['msp-exp430fr2433', true, 'msp-exp430fr2433', 'fr2433', 'fr2433/build/fr2433.hex', ['bench.circ.json', 'fr2433/main.c'], [['fr2433', 'mcu', 'msp-exp430fr2433', 'fr2433/build/fr2433.hex']], 0],
  ]);
  // (an STM32 board's starter, #6647: its main.c blinking its LED by SysTick; its .hex its Build's, not there yet)
  const nu = processorProject(fresh('p'), 'nucleo-f401re'), bp = processorProject(fresh('p'), 'bluepill');
  assert.match(nu.writes[1].text, /^\/\* main\.c: the starter program of a Nucleo-F401RE project \(its STM32F401RE\)\. Its LED \(PA5\) blinks\n/);
  assert.match(nu.writes[1].text, /RCC->AHB1ENR \|= RCC_AHB1ENR_GPIOAEN;[\s\S]*SysTick_Config\(16000000 \/ 1000\);[\s\S]*GPIOA->ODR \^= 1UL << 5;/);
  assert.match(bp.writes[1].text, /Its LED \(PC13, on at 0\)[\s\S]*RCC->APB2ENR \|= RCC_APB2ENR_IOPCEN;[\s\S]*GPIOC->CRH = [\s\S]*SysTick_Config\(8000000 \/ 1000\);/);
  assert.equal(processorProjectText('p', 'arduino-uno', 'uno/build/blink.hex'), 'Project \'p\' made for the Arduino Uno: its program uno/blink.asm, which blinks its LED: Implement\'s Build makes its firmware uno/build/blink.hex.');   // (#7787: no .hex shipped)
  assert.equal(processorProjectText('p', 'bluepill', 'bluepill/bluepill.hex'), 'Project \'p\' made for the Blue Pill: its program bluepill/main.c, which blinks its LED: Implement\'s Build makes its firmware bluepill/bluepill.hex.');
  // (a micro:bit's starter, #6646: a heart beating on its display)
  const mb = processorProject(fresh('p'), 'microbit-v2');
  assert.match(mb.writes[1].text, /^# main\.py: the starter program of a BBC micro:bit v2's project \(MicroPython\): a heart that beats on its display\.\nfrom microbit import \*\n/);
  assert.equal(processorProjectText('p', 'microbit-v2', 'microbit/main.py'), 'Project \'p\' made for the BBC micro:bit v2: its firmware microbit/main.py, which beats a heart on its display.');
  // (a Pico under CircuitPython: its code.py; the runtime written on its node)
  const cp = processorProject(fresh('p'), 'pico', { runtime: 'circuitpython' });
  assert.deepEqual([cp.firmware, readBenchModel(cp.writes[0].text, { path: BENCH_PATH }).system.nodes[0].runtime], ['pico/code.py', 'circuitpython']);
  assert.match(cp.writes[1].text, /digitalio\.DigitalInOut\(board\.LED\)/);
  // (its silinx.json: no profile, its bench's devices with it (#7925 A3), a System's machinery; its System its top, no constraints)
  const r = processorProject(fresh('p'), 'pico');
  assert.deepEqual([r.project[ON_BENCH], systemOnBench(r.project), 'profile' in r.project, r.project.top, 'topSourceType' in r.project, r.project.constraints, r.project.kind],
    [[{ id: 'RP1', kind: 'mcu', board: 'pico', type: 'pico' }], true, false, '', false, null, undefined]);
  // (its nodes, as the Design pane and project_info read them)
  assert.deepEqual(projectDeviceInfo(r.project, { files: [BENCH_PATH, 'pico/main.py'], texts: { [BENCH_PATH]: r.writes[0].text } }).nodes.map(n => [n.id, n.kind, n.files]), [['pico', 'mcu', ['pico/main.py']], ['bench', 'circuit', [BENCH_PATH]]]);
  // (refused: no such board, an FPGA board, another board's runtime)
  assert.deepEqual(processorProject(fresh('p'), 'basys2'), { error: 'no processor board \'basys2\' (the processor boards: arduino-uno, arduino-nano, arduino-pro-mini, arduino-pro-mini-3v3, arduino-mega, arduino-leonardo, pro-micro, pro-micro-3v3, explorer-1632, explorer-1632-dspic33, explorer-1632-pic32, picdem2plus, picdem4, pico, pico-w, pico2, pico2-w, esp32-devkitc, esp32-devkit-v1, esp32-c3-devkitm, esp32-s3-devkitc, xiao-esp32c3, xiao-esp32s3, esp32c3-supermini, nano-esp32, d1-mini, nodemcu-v1, microbit-v2, nano-33-ble, nucleo-f401re, nucleo-f446re, bluepill, blackpill, uno-r4-minima, uno-r4-wifi, msp-exp430g2et, msp-exp430fr2433)' });
  assert.deepEqual(processorProject(fresh('p'), 'arduino-uno', { runtime: 'circuitpython' }), { error: 'the Arduino Uno has no Python firmware to choose' });
  assert.equal(processorProjectText('p', 'pico', 'pico/main.py'), 'Project \'p\' made for the Raspberry Pi Pico: its firmware pico/main.py, which blinks its LED.');
  // (the Explorer 16/32's starter, #7896: its main.c blinking its LED D3 by __delay_ms, built by Silinx's XC16)
  const pic = processorProject(fresh('p'), 'explorer-1632');
  assert.match(pic.writes[1].text, /^\/\* main\.c: the starter program of an Explorer 16\/32 project \(its PIC24FJ1024GB610\)\. Its LED D3 \(RA0\) blinks every half\n/);
  assert.match(pic.writes[1].text, /#define FCY 2000000UL[\s\S]*#include <libpic30\.h>[\s\S]*#pragma config JTAGEN = OFF[\s\S]*TRISAbits\.TRISA0 = 0;[\s\S]*LATAbits\.LATA0 \^= 1;[\s\S]*__delay_ms\(500\);/);
  assert.equal(processorProjectText('p', 'explorer-1632', 'pic/build/pic.hex'), 'Project \'p\' made for the Explorer 16/32: its program pic/main.c, which blinks its LED: Implement\'s Build makes its firmware pic/build/pic.hex.');
});

test('#7735 a new processor project bench only: no System document, its bench its board\'s part alone (its node), its starter a template; its language the preferences\' default', () => {
  for (const b of PROCESSOR_BOARDS) {
    const r = processorProject(fresh('p'), b.id), paths = r.writes.map(w => w.path);
    assert.ok(!paths.some(f => /\.sys\.json$/.test(f)), `${b.id}: ${paths}`);
    const m = JSON.parse(r.writes[0].text);
    assert.deepEqual([paths[0], m.parts.map(p => [p.type, p.label, p.firmware ?? null]), m.wires], [BENCH_PATH, [[b.id, r.node, r.firmware]], []], b.id);
    // (its starter there, every board's (the PIC24's too, #7896): its sources in its node's folder)
    assert.ok(paths.length > 1, b.id);
    assert.ok(paths.slice(1).every(f => f.startsWith(`${r.node}/`)), `${b.id}: ${paths}`);
    // (its System, as the machinery reads it: its node, and the bench's)
    assert.deepEqual(readBenchModel(r.writes[0].text, { path: BENCH_PATH }).system.nodes.map(n => [n.id, n.kind]), [[r.node, 'mcu'], ['bench', 'circuit']], b.id);
  }
  // (the preferences' defaults, #7192: a C board C++ where it takes it, an STM32's and an MSP430's C alone; a Python board
  // CircuitPython where it runs it, its starter code.py; a runtime chosen wins)
  const langs = { c: 'cpp', python: 'circuitpython' };
  const part = (board, o = {}) => { const r = processorProject(fresh('p'), board, { languages: langs, ...o }); const p = JSON.parse(r.writes[0].text).parts[0]; return [p.lang ?? null, p.runtime ?? null, r.firmware]; };
  assert.deepEqual(part('arduino-uno'), ['cpp', null, 'uno/build/blink.hex']);
  assert.deepEqual(part('nucleo-f401re'), ['c', null, 'nucleo/build/nucleo.hex']);
  assert.deepEqual(part('msp-exp430g2et'), ['c', null, 'g2et/build/g2et.hex']);
  assert.deepEqual(part('pico'), ['micropython', 'circuitpython', 'pico/code.py']);
  assert.deepEqual(part('pico', { runtime: 'micropython' }), ['micropython', null, 'pico/main.py']);
  assert.deepEqual(part('esp32-devkitc'), ['micropython', null, 'esp32/main.py']);   // (no CircuitPython of its own here)
  // (none set: C, MicroPython)
  const plain = processorProject(fresh('p'), 'arduino-uno');
  assert.equal(JSON.parse(plain.writes[0].text).parts[0].lang, 'c');
});

test('#6086 a single device project\'s processor node: its node on a processor board, by the board, not by the kind\'s name', () => {
  for (const b of PROCESSOR_BOARDS) {
    const r = processorProject(fresh('p'), b.id);
    const sys = readBenchModel(r.writes[0].text).system;
    assert.equal(processorNodeOf(sys)?.id, r.node, b.id);
    assert.equal(processorNodeOf(sys).board, b.id, b.id);
  }
  // (an FPGA node before it: the processor board's node; a node of kind mcu on no processor board: none)
  const sys = { nodes: [{ id: 'fpga', kind: 'fpga', board: 'basys2-250' }, { id: 'uno', kind: 'mcu', board: 'arduino-uno' }] };
  assert.equal(processorNodeOf(sys), sys.nodes[1]);
  assert.equal(processorNodeOf({ nodes: [{ id: 'u', kind: 'mcu', board: 'basys2-250' }, { id: 'f', kind: 'fpga' }] }), undefined);
  for (const none of [undefined, null, {}, { nodes: [] }]) assert.equal(processorNodeOf(none), undefined);
});

test('#5756 the AVR starter: its .hex its .asm assembled; run, its LED L (D13) toggled every 21 x 256 x 256 x 3 cycles or so', async () => {
  const r = processorProject(fresh('p'), 'arduino-uno');
  const asm = r.writes.find(w => w.path.endsWith('.asm')).text;
  const lines = asm.split('\n').map(l => l.replace(/;.*/, '').trim()).filter(Boolean);
  assert.equal(intelHex(avrAssemble(lines)), AVR_BLINK_HEX);
  await loadAvr8js();
  const node = new AvrNode({ firmware: { name: 'uno/blink.hex', data: AVR_BLINK_HEX } });
  const d13 = node.advanceTo(1e12 * 0.6).filter(c => c.pin === 'D13');   // (0.6 s)
  const highs = d13.filter(c => c.value === 1).map(c => c.t), lows = d13.filter(c => c.value === 0).map(c => c.t);
  assert.ok(highs.length >= 2 && lows.length >= 2, JSON.stringify(d13.slice(0, 6)));
  // (a period of ~2 × 4.1 million cycles: 2 × 21 × (256 × (256 × 3 + 3) + 3) + its loop's)
  const half = (lows.find(t => t > highs[0]) - highs[0]) / CYCLE_PS;
  assert.ok(half > 4.0e6 && half < 4.3e6, String(half));
});

test('#6477 a bench-only System: nothing to migrate; its bench holding its Arduino alone (the FPGA and the cable taken off) a single device of that board', () => {
  const dir = path.join(ROOT, 'examples', 'uart-avr');
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  // (as its copy has them: its bench at the root, #7426)
  const at = f => (f === FOLDER_BENCH_PATH ? BENCH_PATH : f);
  const raw = fs.readdirSync(dir, { recursive: true }).map(f => String(f).replaceAll('\\', '/')).filter(f => fs.statSync(path.join(dir, f)).isFile());
  const files = raw.map(at), texts = Object.fromEntries(raw.filter(f => /\.(json|ucf)$/.test(f)).map(f => [at(f), fs.readFileSync(path.join(dir, f), 'utf8')]));
  // (the example bench-only, #6477: nothing to migrate)
  assert.equal(migrateToBench(files, texts), null);
  const m = JSON.parse(texts[BENCH_PATH]);
  const both = withBenchDevices(pj, texts[BENCH_PATH]);
  assert.deepEqual([both[ON_BENCH].map(d => [d.id, d.kind]), oneDevice(both), systemOnBench(both)], [[['M1', 'mcu'], ['F1', 'fpga']], false, true]);
  // (its Uno alone on its bench, #6590: the FPGA and the cable taken off)
  const unoAlone = JSON.stringify({ ...m, parts: m.parts.filter(p => p.label !== 'fpga'), cables: [] });
  const one = withBenchDevices(pj, unoAlone);
  assert.deepEqual([one[ON_BENCH].map(d => [d.id, d.kind, d.board]), oneDevice(one), systemOnBench(one)], [[['M1', 'mcu', 'arduino-uno']], true, true]);
  assert.deepEqual(readBenchModel(unoAlone, { path: BENCH_PATH }).system.nodes.map(n => n.id), ['uno', 'bench']);
});

// #7631: a processor board's single device project is no multi-device project; a bench of several devices is; an FPGA's, a
// circuit's, none is; read without its bench, one FPGA's, whatever its profile (#7925)
test('#7631 #7925 isMultiDevice: a bench of several devices, not a processor board\'s alone; read without its bench, none', () => {
  const on = (pj, ...devs) => ({ ...pj, [ON_BENCH]: devs });
  const U = { id: 'uno', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' }, F = { id: 'basys2', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' };
  assert.equal(isMultiDevice(on({ board: 'arduino-uno' }, U)), false);
  assert.equal(isMultiDevice(on({ board: null }, F, U)), true);
  assert.equal(isMultiDevice(on({ board: 'basys2' }, F)), false);
  assert.equal(isMultiDevice(on({})), false);
  for (const pj of [{ profile: 'embedded', board: 'pico-w' }, { profile: 'system', board: null }, { profile: 'system' }, { kind: 'system' }, { profile: 'fpga', board: 'basys2' }, { profile: 'design' }, null]) {
    assert.equal(isMultiDevice(pj), false, JSON.stringify(pj));
  }
});
