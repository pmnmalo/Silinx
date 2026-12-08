// A single device project for a processor board alone (#5756, roadmap #5753: core/processor-board.js): for each processor board its
// silinx.json (a System of its one node with its board named: Board mode), its bench holding its board alone (no System
// document, #7735) and its starter files, its language the preferences' default (#7192); the
// AVR starter's .hex its .asm assembled, run on the AVR node: its LED L (D13) toggled every ~4 million cycles; its mode
// changes: up to System (its board's name dropped, nothing moved), a System down to its Arduino node (its System rewritten
// with it alone), down to Circuit refused, a processor board refused to a Circuit project.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processorProject, processorProjectText, processorBoardOf, processorNodeOf, isMultiDevice, AVR_BLINK_HEX, PROCESSOR_BOARDS } from '../core/processor-board.js';
import { modeOf } from '../core/project-mode.js';
import { modeChange } from '../core/mode-change.js';
import { readSystem, BENCH_PATH, FOLDER_BENCH_PATH } from '../core/system-doc.js';
import { migrateToBench } from '../core/bench-migrate.js';
import { projectNodes } from '../core/project-nodes.js';
import { newProjectJson } from '../core/project-defaults.js';
import { setBuildChannel } from '../core/build-channel.js';
import { AvrNode, loadAvr8js, CYCLE_PS } from '../core/system-sim-avr.js';
import { avrAssemble, intelHex } from './avr-asm.mjs';

setBuildChannel('dev');
after(() => setBuildChannel('dev'));
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fresh = name => newProjectJson(name);

test('#5756 each processor board\'s project: a System of its one node (its bench\'s, #7735), its board named, Board mode; its starter', () => {
  const made = PROCESSOR_BOARDS.map(b => {
    const r = processorProject(fresh('p'), b.id);
    assert.equal(r.error, undefined, b.id);
    const sys = readSystem(r.writes[0].text, { path: BENCH_PATH }).system;
    return [b.id, modeOf(r.project), processorBoardOf(r.project), r.node, r.firmware, r.writes.map(w => w.path), sys.nodes.filter(n => n.kind === 'mcu').map(n => [n.id, n.kind, n.board, n.firmware]), sys.links.length];
  });
  assert.deepEqual(made, [
    ['arduino-uno', 'board', 'arduino-uno', 'uno', 'uno/build/blink.hex', ['bench.circ.json', 'uno/blink.asm'], [['uno', 'mcu', 'arduino-uno', 'uno/build/blink.hex']], 0],
    ['arduino-nano', 'board', 'arduino-nano', 'nano', 'nano/build/blink.hex', ['bench.circ.json', 'nano/blink.asm'], [['nano', 'mcu', 'arduino-nano', 'nano/build/blink.hex']], 0],
    ['explorer-1632', 'board', 'explorer-1632', 'pic', 'pic/build/pic.hex', ['bench.circ.json', 'pic/main.c'], [['pic', 'mcu', 'explorer-1632', 'pic/build/pic.hex']], 0],
    ['pico', 'board', 'pico', 'pico', 'pico/main.py', ['bench.circ.json', 'pico/main.py'], [['pico', 'mcu', 'pico', 'pico/main.py']], 0],
    ['pico-w', 'board', 'pico-w', 'picow', 'picow/main.py', ['bench.circ.json', 'picow/main.py'], [['picow', 'mcu', 'pico-w', 'picow/main.py']], 0],
    ['pico2', 'board', 'pico2', 'pico2', 'pico2/main.py', ['bench.circ.json', 'pico2/main.py'], [['pico2', 'mcu', 'pico2', 'pico2/main.py']], 0],
    ['pico2-w', 'board', 'pico2-w', 'pico2w', 'pico2w/main.py', ['bench.circ.json', 'pico2w/main.py'], [['pico2w', 'mcu', 'pico2-w', 'pico2w/main.py']], 0],
    ['esp32-devkitc', 'board', 'esp32-devkitc', 'esp32', 'esp32/main.py', ['bench.circ.json', 'esp32/main.py'], [['esp32', 'mcu', 'esp32-devkitc', 'esp32/main.py']], 0],
    ['esp32-c3-devkitm', 'board', 'esp32-c3-devkitm', 'esp32c3', 'esp32c3/main.py', ['bench.circ.json', 'esp32c3/main.py'], [['esp32c3', 'mcu', 'esp32-c3-devkitm', 'esp32c3/main.py']], 0],
    ['esp32-s3-devkitc', 'board', 'esp32-s3-devkitc', 'esp32s3', 'esp32s3/main.py', ['bench.circ.json', 'esp32s3/main.py'], [['esp32s3', 'mcu', 'esp32-s3-devkitc', 'esp32s3/main.py']], 0],
    ['microbit-v2', 'board', 'microbit-v2', 'microbit', 'microbit/main.py', ['bench.circ.json', 'microbit/main.py'], [['microbit', 'mcu', 'microbit-v2', 'microbit/main.py']], 0],
    ['nucleo-f401re', 'board', 'nucleo-f401re', 'nucleo', 'nucleo/build/nucleo.hex', ['bench.circ.json', 'nucleo/main.c'], [['nucleo', 'mcu', 'nucleo-f401re', 'nucleo/build/nucleo.hex']], 0],
    ['bluepill', 'board', 'bluepill', 'bluepill', 'bluepill/build/bluepill.hex', ['bench.circ.json', 'bluepill/main.c'], [['bluepill', 'mcu', 'bluepill', 'bluepill/build/bluepill.hex']], 0],
    ['msp-exp430g2et', 'board', 'msp-exp430g2et', 'g2et', 'g2et/build/g2et.hex', ['bench.circ.json', 'g2et/main.c'], [['g2et', 'mcu', 'msp-exp430g2et', 'g2et/build/g2et.hex']], 0],
    ['msp-exp430fr2433', 'board', 'msp-exp430fr2433', 'fr2433', 'fr2433/build/fr2433.hex', ['bench.circ.json', 'fr2433/main.c'], [['fr2433', 'mcu', 'msp-exp430fr2433', 'fr2433/build/fr2433.hex']], 0],
  ]);
  // (an STM32 board's starter, #6647: its main.c blinking its LED by SysTick; its .hex its Build's, not there yet)
  const nu = processorProject(fresh('p'), 'nucleo-f401re'), bp = processorProject(fresh('p'), 'bluepill');
  assert.match(nu.writes[1].text, /^\/\* main\.c: the starter program of a Nucleo-F401RE project \(its STM32F401RE\)\. Its LED \(PA5\) blinks\n/);
  assert.match(nu.writes[1].text, /RCC->AHB1ENR \|= RCC_AHB1ENR_GPIOAEN;[\s\S]*SysTick_Config\(16000000 \/ 1000\);[\s\S]*GPIOA->ODR \^= 1UL << 5;/);
  assert.match(bp.writes[1].text, /Its LED \(PC13, on at 0\)[\s\S]*RCC->APB2ENR \|= RCC_APB2ENR_IOPCEN;[\s\S]*GPIOC->CRH = [\s\S]*SysTick_Config\(8000000 \/ 1000\);/);
  assert.equal(processorProjectText('p', 'arduino-uno', 'uno/build/blink.hex'), 'Single device project \'p\' made for the Arduino Uno: its program uno/blink.asm, which blinks its LED: Implement\'s Build makes its firmware uno/build/blink.hex.');   // (#7787: no .hex shipped)
  assert.equal(processorProjectText('p', 'bluepill', 'bluepill/bluepill.hex'), 'Single device project \'p\' made for the Blue Pill: its program bluepill/main.c, which blinks its LED: Implement\'s Build makes its firmware bluepill/bluepill.hex.');
  // (a micro:bit's starter, #6646: a heart beating on its display)
  const mb = processorProject(fresh('p'), 'microbit-v2');
  assert.match(mb.writes[1].text, /^# main\.py: the starter program of a BBC micro:bit v2's project \(MicroPython\): a heart that beats on its display\.\nfrom microbit import \*\n/);
  assert.equal(processorProjectText('p', 'microbit-v2', 'microbit/main.py'), 'Single device project \'p\' made for the BBC micro:bit v2: its firmware microbit/main.py, which beats a heart on its display.');
  // (a Pico under CircuitPython: its code.py; the runtime written on its node)
  const cp = processorProject(fresh('p'), 'pico', { runtime: 'circuitpython' });
  assert.deepEqual([cp.firmware, readSystem(cp.writes[0].text, { path: BENCH_PATH }).system.nodes[0].runtime], ['pico/code.py', 'circuitpython']);
  assert.match(cp.writes[1].text, /digitalio\.DigitalInOut\(board\.LED\)/);
  // (its silinx.json: Embedded / SoC's profile, its System its top, no constraints)
  const r = processorProject(fresh('p'), 'pico');
  assert.deepEqual([r.project.profile, r.project.top, 'topSourceType' in r.project, r.project.constraints, r.project.kind], ['embedded', '', false, null, undefined]);
  // (its nodes, as the Design pane and project_info read them)
  assert.deepEqual(projectNodes(r.project, { files: [BENCH_PATH, 'pico/main.py'], texts: { [BENCH_PATH]: r.writes[0].text } }).nodes.map(n => [n.id, n.kind, n.files]), [['pico', 'mcu', ['pico/main.py']], ['bench', 'circuit', [BENCH_PATH]]]);
  // (refused: no such board, an FPGA board, another board's runtime)
  assert.deepEqual(processorProject(fresh('p'), 'basys2'), { error: 'no processor board \'basys2\' (the processor boards: arduino-uno, arduino-nano, explorer-1632, pico, pico-w, pico2, pico2-w, esp32-devkitc, esp32-c3-devkitm, esp32-s3-devkitc, microbit-v2, nucleo-f401re, bluepill, msp-exp430g2et, msp-exp430fr2433)' });
  assert.deepEqual(processorProject(fresh('p'), 'arduino-uno', { runtime: 'circuitpython' }), { error: 'the Arduino Uno has no Python firmware to choose' });
  assert.equal(processorProjectText('p', 'pico', 'pico/main.py'), 'Single device project \'p\' made for the Raspberry Pi Pico: its firmware pico/main.py, which blinks its LED.');
  // (the Explorer 16/32's starter, #7896: its main.c blinking its LED D3 by __delay_ms, built by Silinx's XC16)
  const pic = processorProject(fresh('p'), 'explorer-1632');
  assert.match(pic.writes[1].text, /^\/\* main\.c: the starter program of an Explorer 16\/32 project \(its PIC24FJ1024GB610\)\. Its LED D3 \(RA0\) blinks every half\n/);
  assert.match(pic.writes[1].text, /#define FCY 2000000UL[\s\S]*#include <libpic30\.h>[\s\S]*#pragma config JTAGEN = OFF[\s\S]*TRISAbits\.TRISA0 = 0;[\s\S]*LATAbits\.LATA0 \^= 1;[\s\S]*__delay_ms\(500\);/);
  assert.equal(processorProjectText('p', 'explorer-1632', 'pic/build/pic.hex'), 'Single device project \'p\' made for the Explorer 16/32: its program pic/main.c, which blinks its LED: Implement\'s Build makes its firmware pic/build/pic.hex.');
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
    assert.deepEqual(readSystem(r.writes[0].text, { path: BENCH_PATH }).system.nodes.map(n => [n.id, n.kind]), [[r.node, 'mcu'], ['bench', 'circuit']], b.id);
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
    const sys = readSystem(r.writes[0].text).system;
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

test('#5756 a processor board\'s mode changes: up to System, a System down to its Arduino, down to Circuit refused', () => {
  const r = processorProject(fresh('p'), 'pico');
  const files = r.writes.map(w => w.path), texts = { [BENCH_PATH]: r.writes[0].text };
  const up = modeChange(r.project, 'system', { files, texts });
  assert.deepEqual([modeOf(up.project), up.project.board, up.moves, up.write, up.lost, up.done], ['system', null, [], null, [], ['its board the System\'s first node, pico (pico), its files in its folder already']]);
  assert.deepEqual(modeChange(r.project, 'circuit', { files, texts }), { error: 'the project \'p\' is a processor board\'s (Raspberry Pi Pico): its firmware is no drawing, so it cannot be a Circuit project' });
  // (a Circuit project given a processor board: refused)
  assert.deepEqual(modeChange({ name: 'c', kind: 'design' }, 'board', { board: 'pico' }), { error: 'pico is a processor board: a Circuit project\'s drawings go to an FPGA board (a processor board\'s project: New Project ▸ Board)' });
  // (the uart-avr System kept to its Arduino: its System its node alone, rewritten; the FPGA node said lost)
  const dir = path.join(ROOT, 'examples', 'uart-avr');
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  // (its System its bench's, #6477; the example's in bench/, format 3's, its copy's at the root, #7426)
  const benchText = fs.readFileSync(path.join(dir, FOLDER_BENCH_PATH), 'utf8');
  // (refused while its bench holds the FPGA too, and the cable, #6590; the Uno alone on it: kept)
  assert.match(modeChange(pj, 'board', { files: [BENCH_PATH], texts: { [BENCH_PATH]: benchText }, keep: 'uno' }).error, /^the project 'uart-avr' cannot go down to a single device: it holds 2 boards \(uno, fpga\)/);
  const m = JSON.parse(benchText), unoAlone = JSON.stringify({ ...m, parts: m.parts.filter(p => p.label !== 'fpga'), cables: [] });
  const down = modeChange(pj, 'board', { files: [BENCH_PATH, 'uno/hello.hex'], texts: { [BENCH_PATH]: unoAlone }, keep: 'uno' });
  const one = readSystem(down.write.text, { path: BENCH_PATH }).system;
  assert.deepEqual([modeOf(down.project), down.project.board, down.write.path, one.nodes.map(n => n.id), one.links], ['board', 'arduino-uno', BENCH_PATH, ['uno', 'bench'], []]);
  assert.deepEqual(down.lost, [`its bench ${BENCH_PATH} rewritten with the node alone`]);
  assert.match(modeChange(pj, 'circuit', { files: [BENCH_PATH], texts: { [BENCH_PATH]: unoAlone }, keep: 'uno' }).error, /^the project 'uart-avr' cannot go down to a circuit: it holds 1 board \(uno\)/);
});

test('#6477 a bench-only System kept to its Arduino: its bench rewritten with the Uno alone (no System document written into it), said', () => {
  const dir = path.join(ROOT, 'examples', 'uart-avr');
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  // (as its copy has them: its bench at the root, #7426)
  const at = f => (f === FOLDER_BENCH_PATH ? BENCH_PATH : f);
  const raw = fs.readdirSync(dir, { recursive: true }).map(f => String(f).replaceAll('\\', '/')).filter(f => fs.statSync(path.join(dir, f)).isFile());
  const files = raw.map(at), texts = Object.fromEntries(raw.filter(f => /\.(json|ucf)$/.test(f)).map(f => [at(f), fs.readFileSync(path.join(dir, f), 'utf8')]));
  // (the example bench-only, #6477: nothing to migrate)
  assert.equal(migrateToBench(files, texts), null);
  // (its Uno alone on its bench, #6590: the FPGA and the cable taken off)
  const m = JSON.parse(texts[BENCH_PATH]);
  const down = modeChange(pj, 'board', { files, texts: { ...texts, [BENCH_PATH]: JSON.stringify({ ...m, parts: m.parts.filter(p => p.label !== 'fpga'), cables: [] }) }, keep: 'uno' });
  assert.equal(down.write.path, BENCH_PATH);
  const bench = JSON.parse(down.write.text);
  assert.equal(bench.format, 'silinx-circuit');
  assert.deepEqual([bench.parts.filter(p => p.label).map(p => [p.label, p.type]), readSystem(down.write.text, { path: BENCH_PATH }).system.nodes.map(n => n.id)], [[['uno', 'arduino-uno']], ['uno', 'bench']]);
  assert.ok(down.lost.includes(`its bench ${BENCH_PATH} rewritten with the node alone`), down.lost.join('\n'));
  assert.equal(modeOf(down.project), 'board');
});

// #7631: a processor board's single device project (its embedded profile a System's too) is no multi-device project; one of a
// System's profile with no processor board is; an FPGA's, a design project's, none is
test('#7631 isMultiDevice: a System profile\'s project that is no processor board\'s', () => {
  assert.equal(isMultiDevice({ profile: 'embedded', board: 'pico-w' }), false);
  assert.equal(isMultiDevice({ profile: 'embedded', board: 'arduino-uno' }), false);
  assert.equal(isMultiDevice({ profile: 'system', board: null }), true);
  assert.equal(isMultiDevice({ profile: 'system' }), true);
  assert.equal(isMultiDevice({ profile: 'fpga', board: 'basys2' }), false);
  assert.equal(isMultiDevice({ profile: 'design' }), false);
  assert.equal(isMultiDevice(null), false);
});
