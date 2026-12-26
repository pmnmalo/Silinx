// The Arduino Uno R4 WiFi (#10124): its row beside the Minima's; its LED matrix (core/uno-r4-matrix.js) against its schematic's
// numbering and on the bench's run (core/bench-emu.js), scanned by a program: its picture, an LED dimmed, a matrix left alone
// costing nothing; its USB's serial port, the UART SCI9 on pins of no header, with its TX and RX LEDs, and D1 and D0 the
// UART SCI2's; Check Bench's word on a cable to SCI9; its drawing where its pinout has it and its chip under Show inside, the
// Minima's too; the MCP server's project of it, its Build and its matrix in try_it; its texts in Portuguese.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { clangRun } from './stm32-lib.mjs';
import { SCAN } from './uno-r4-matrix-lib.mjs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { mcuBoard, mcuType, normalizeSystem } from '../core/bench-doc.js';
import { nodeRa4m1 } from '../core/bench-plan.js';
import { processorProject } from '../core/processor-board.js';
import { buildRa4m1Node } from '../core/ra4m1-device-build.js';
import { systemPlan } from '../core/bench-build.js';
import { emulationBoards, withBoards, watchBoards, boardStates } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { checkSystem } from '../core/bench-check.js';
import { fidelityProblem } from '../core/bench-contract.js';
import { unoR4Contract, UNO_R4_WIFI_FIDELITY, UNO_R4_FIDELITY, UNO_R4_WIFI_PINS } from '../core/bench-sim-ra4m1.js';
import { MATRIX_LEDS, MATRIX_PINS, matrixShows, matrixText } from '../core/uno-r4-matrix.js';
import { MCU_CHIP, MCU_LANES, hasMcuChip, mcuPoints, mcuWiring } from '../core/board-chip-mcu.js';
import { routeWires } from '../core/board-chip-route.js';
import { BOARD_ART, BOARD_PARTS } from '../core/circuit-boards.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const MS = 1e9, ID = 'uno-r4-wifi';
const uart = (name) => [{ name, kind: 'uart', baud: 9600, frame: '8N1' }];
const starter = (id) => processorProject({ name: 'p' }, id).writes.find((w) => /main\.c$/.test(w.path)).text;

/** The program `c` on the board alone: its run, its boards; over(t0, t1): the board's state over [t0, t1] ms. */
async function bench(c, { board = ID, interfaces = [] } = {}) {
  const n = { id: 'u', kind: 'mcu', board, firmware: 'u/build/u.hex', interfaces }, r = await buildRa4m1Node(n, nodeRa4m1(n, ['u/main.c']), async () => c, clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], `${r.error}\n${r.lines?.join('\n')}`);
  const sys = normalizeSystem({ name: 's', nodes: [n], links: [] }), inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { u: { name: n.firmware, data: r.hex } } };
  const boards = emulationBoards(sys, inputs), run = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(run.sim, boards);
  return { boards, inputs, run, sim: run.sim, over: (t0, t1) => { run.sim.run(t0 * MS); boardStates(run.sim, boards, 0, t0 * MS); run.sim.run(t1 * MS); return boardStates(run.sim, boards, t0 * MS, t1 * MS).u; } };
}

test('#10124 its row: an Uno R4 as the Minima, its serial port its USB\'s SCI9, its matrix\'s pins on no header', () => {
  const b = mcuBoard(ID), m = mcuBoard('uno-r4-minima');
  assert.deepEqual([b.name, mcuType(b), b.arch, b.build, b.mcu, b.clockHz, b.vio, b.led, b.langs], ['Arduino Uno R4 WiFi', 'avr', 'ra4m1', 'ra4m1', 'RA4M1', 48e6, 5, 'D13', ['c']]);
  assert.deepEqual([b.pins, b.usbUart, b.uarts[b.usbUart], b.uarts.SCI2], [m.pins, 'SCI9', { tx: 'P109', rx: 'P110' }, { tx: 'D1', rx: 'D0' }]);
  // (its header as Arduino's full pinout of the ABX00087 lists it: D0 to D13, then A0 to A5)
  assert.equal([...b.pins].map((p) => UNO_R4_WIFI_PINS[p]).join(' '), 'P301 P302 P104 P105 P106 P107 P111 P112 P304 P303 P103 P411 P410 P102 P014 P000 P001 P002 P101 P100');
  const header = Object.values(UNO_R4_WIFI_PINS);
  assert.ok(b.onBoard.every((p) => !header.includes(p)));
  const contract = unoR4Contract({ board: ID, firmware: { name: 'n.txt', data: '' } });
  assert.deepEqual([fidelityProblem(UNO_R4_WIFI_FIDELITY), contract.fidelity, UNO_R4_WIFI_FIDELITY.slice(0, UNO_R4_FIDELITY.length)], [null, UNO_R4_WIFI_FIDELITY, UNO_R4_FIDELITY]);
});

test('#10124 the matrix: its 96 LEDs each between two pins of its own, its schematic\'s; its brightness against an LED scanned alone', () => {
  assert.equal(MATRIX_LEDS.length, 96);
  assert.equal(new Set(MATRIX_LEDS.map(String)).size, 96, 'no two alike');
  assert.ok(MATRIX_LEDS.every(([a, k]) => a !== k));
  // (written here from the ABX00087's schematic, none of it read from the tables: sheet 1's block U_LEDMATRIX, each of its ports 0
  // to 10 on the RA4M1's net of that name; sheet 2's lines ROW0 to ROW10, each from one of those ports through its 330 ohms)
  assert.deepEqual([...MATRIX_PINS], ['P003', 'P004', 'P011', 'P012', 'P013', 'P015', 'P204', 'P205', 'P206', 'P212', 'P213']);
  const ROW = ['P205', 'P012', 'P013', 'P206', 'P003', 'P204', 'P015', 'P004', 'P011', 'P213', 'P212'], drawn = [];
  // (its LEDs in pairs, row by row under each line, from ROW0's column: the odd one's cathode on the line, the even one's anode)
  for (let line = 1; line <= 10; line++) for (let col = 0; col < line; col++) drawn.push([ROW[col], ROW[line]], [ROW[line], ROW[col]]);
  assert.deepEqual(MATRIX_LEDS.map((l) => l.map((i) => MATRIX_PINS[i])), drawn.slice(0, 96));
  // (sheet 2's D1, D2, D3, D12, D13, D42, D73, D90 and D96, their lines ROWn and those lines' pins)
  assert.deepEqual([1, 2, 3, 12, 13, 42, 73, 90, 96].map((n) => MATRIX_LEDS[n - 1].map((i) => MATRIX_PINS[i])),
    [['P205', 'P012'], ['P012', 'P205'], ['P205', 'P013'], ['P206', 'P013'], ['P205', 'P003'], ['P015', 'P204'], ['P205', 'P213'], ['P213', 'P011'], ['P212', 'P013']]);
  const none = () => MATRIX_PINS.map(() => [0, null]);
  const drive = (led, on, off) => { const x = none(), [a, k] = MATRIX_LEDS[led]; x[a].push(on, 1, off, null); x[k].push(on, 0, off, null); return x; };
  const lit = (x, t1 = 50 * MS) => matrixShows(x, t1).map((v, i) => [i, Math.round(v * 1000) / 1000]).filter(([, v]) => v);
  assert.deepEqual(lit(none()), []);
  assert.deepEqual(lit(drive(17, 0, 50 * MS / 96)), [[17, 1]], '1/96 of the time: full');
  assert.deepEqual(lit(drive(17, 0, 50 * MS / 192)), [[17, 0.5]], 'half of it: half');
  assert.deepEqual(lit(drive(17, 0, 50 * MS)), [[17, 1]], 'all of it: full, no more');
  assert.deepEqual(lit(drive(17, 0, 50 * MS), 120 * MS), [], 'what was over 50 ms ago not seen');
  // (one pin at 1 and all the others at 0: every LED from it, a row of the scan)
  const all = none().map((x, i) => [0, i === 3 ? 1 : 0]);
  assert.deepEqual(lit(all).map(([i]) => i), MATRIX_LEDS.flatMap(([a], i) => (a === 3 ? [i] : [])));
  const long = none();
  for (let k = 1; k <= 1000; k++) long[0].push(k * MS, k % 2);
  matrixShows(long, 1000 * MS);
  assert.ok(long[0].length <= 104 && long[0][0] <= 950 * MS, 'its trace cut to what is seen');
  assert.equal(matrixText([1, 0.5, 0.01, ...Array(93).fill(0)]), '951000000000:000000000000:000000000000:000000000000:000000000000:000000000000:000000000000:000000000000');
});

test('#10124 the matrix on the bench: a picture scanned an LED at a time, fully lit; dimmed to half; its other LEDs dark; no warning', async () => {
  const frame = [0xA5A5F00F, 0x12345678, 0xFFFF0000], on = Array.from({ length: 96 }, (_, i) => (frame[i >> 5] >>> (i & 31)) & 1);
  for (const [full, want] of [[true, 1], [false, 0.5]]) {
    const s = await bench(SCAN(frame, full)), { matrix } = s.over(100, 133);
    matrix.forEach((v, i) => assert.ok(Math.abs(v - want * on[i]) < 0.12, `LED ${i + 1}: ${v}, not about ${want * on[i]}`));
    assert.deepEqual([s.sim.messages('warning'), s.sim.messages('error')], [[], []]);
  }
});

test('#10124 a program that leaves the matrix alone: nothing counted of it, the bench\'s run no longer than the Minima\'s; its starter\'s L on half of each second', async () => {
  const s = await bench(starter(ID)), m = await bench(starter('uno-r4-minima'), { board: 'uno-r4-minima' });
  const a = s.over(0, 500), b = s.over(500, 1000);
  m.over(0, 500); m.over(500, 1000);
  assert.deepEqual([Math.round((a.led + b.led) * 5) / 10, b.lights, s.sim.messages('warning'), s.sim.messages('error')], [0.5, { TX: 0, RX: 0 }, [], []]);
  assert.ok(a.matrix === b.matrix && Object.isFrozen(b.matrix) && b.matrix.every((v) => v === 0), 'the same dark picture');
  assert.ok(MATRIX_PINS.every((p) => s.sim.watched.get(`u.${p}`).length === 2), 'no change kept');
  assert.deepEqual(s.sim.stats, m.sim.stats, 'the same windows and changes');
  assert.match(starter(ID), /L \(D13, P102\)[\s\S]*PDR \|= 1U << 2; .*P102[\s\S]*PODR \^= 1U << 2; /);
  assert.match(starter('uno-r4-minima'), /L \(D13, P111\)[\s\S]*PDR \|= 1U << 11; .*P111[\s\S]*PODR \^= 1U << 11; /);
});

// both serial ports on, at 9600 baud: SCI9's letters echoed, each sent on SCI2 too
const ECHO = `#include "ra4m1.h"
int main(void) {
  R_MSTP->MSTPCRB &= ~(R_MSTP_MSTPCRB_MSTPB22_Msk | R_MSTP_MSTPCRB_MSTPB29_Msk);
  R_PFS_Unlock();
  R_PFS->PORT[1].PIN[9].PmnPFS = 0x05010000;
  R_PFS->PORT[1].PIN[10].PmnPFS = 0x05010000;
  R_PFS->PORT[3].PIN[2].PmnPFS = 0x04010000;
  R_PFS_Lock();
  R_SCI9->BRR = R_SCI2->BRR = 155;
  R_SCI2->SCR = R_SCI0_SCR_TE_Msk;
  R_SCI9->SCR = R_SCI0_SCR_TE_Msk | R_SCI0_SCR_RE_Msk;
  for (;;) {
    while (!(R_SCI9->SSR & R_SCI0_SSR_RDRF_Msk)) { }
    uint8_t c = R_SCI9->RDR;
    R_SCI9->TDR = c;
    R_SCI2->TDR = c;
  }
}
`;

test('#10124 its USB\'s serial port: what is typed read on P110 and echoed on P109, its RX and TX LEDs on as they carry it; D1 the UART SCI2\'s', async () => {
  const s = await bench(ECHO, { interfaces: uart('SCI9') });
  assert.deepEqual(s.inputs.plan.wires.map((w) => [w.from, w.to]), [['u.P109', 'u_usb.rx'], ['u_usb.tx', 'u.P110']]);
  assert.deepEqual(s.boards[0].leds.map((x) => [x.name, x.pin, x.from ?? null]), [['TX', 'P109', null], ['RX', 'P110', 'u_usb.tx']]);
  s.sim.run(10 * MS);
  const term = s.sim.nodes.get('u_usb');
  (term.engine ?? term).send([...Buffer.from('Hi, R4!')]);
  s.sim.run(12 * MS);
  assert.ok(s.sim.watched.get('u.D1').length > 8, 'D1 sends too');
  const lit = s.over(12, 15), after = s.over(30, 40);
  assert.ok(lit.lights.RX > 0.2 && lit.lights.TX > 0.2, JSON.stringify(lit.lights));
  assert.deepEqual(after.lights, { TX: 0, RX: 0 });
  assert.equal(Buffer.from((term.engine ?? term).received.map((x) => x.byte ?? x)).toString(), 'Hi, R4!');
  assert.deepEqual([s.sim.messages('warning'), s.sim.messages('error')], [[], []]);
});

test('#10124 Check Bench: a cable from SCI9 to another board refused, to a serial terminal not; a 3.3 V output on SCI2\'s D0, under the 4 V it needs, warned about', () => {
  const said = (name, other) => checkSystem(normalizeSystem({ name: 's', nodes: [{ id: 'u', kind: 'mcu', board: ID, interfaces: uart(name) }, other], links: [{ id: 'serial', kind: 'uart', a: `u.${name}`, b: `${other.id}.${other.interfaces[0].name}` }] }), {})
    .filter((x) => /^serial/.test(x.message)).map((x) => `${x.severity}: ${x.message}`);
  const nucleo = { id: 'nu', kind: 'mcu', board: 'nucleo-f401re', interfaces: uart('USART2') };
  const refused = "serial: u.SCI9 is its board's USB serial port: link it to a serial terminal (nu.USART2 is an mcu device's)";
  assert.deepEqual(said('SCI9', nucleo), [`error: ${refused}`]);
  assert.deepEqual(said('SCI9', { id: 't', kind: 'terminal', interfaces: uart('uart') }), []);
  assert.deepEqual(said('SCI2', nucleo), ['warning: serial: nu\'s PA2, a 3.3 V output, drives u\'s D0, a 5 V input of the Arduino Uno R4 WiFi: the input may not read it high (at most 3.3 V, it needs 4 V); use a level shifter']);
  assert.notEqual(t(refused), refused);
});

test('#10124 its drawing: the Minima\'s outline and headers; its LEDs, its matrix\'s 96 and its parts on it, their tips', async () => {
  const { arduinoArt } = await import('../web/js/emulator-arduino.js');
  const { UNO_R4_WIFI_LEDS, matrixLedAt } = await import('../web/js/emulator-arduino-r4-wifi.js');
  const { mcuPlaces } = await import('../web/js/circuit-draw-mcu.js');
  const { ledTip, partTip } = await import('../web/js/circuit-draw-tips.js');
  const a = BOARD_ART[ID], of = (id) => BOARD_PARTS.find((p) => p.type === id).pins.map((q) => [q.name, q.dx, q.dy]);
  assert.deepEqual([a, of(ID)], [BOARD_ART['uno-r4-minima'], of('uno-r4-minima')]);
  const art = arduinoArt(mcuBoard(ID)), places = mcuPlaces(ID), leds = places.filter((q) => q.part === 'matrix');
  assert.deepEqual([places.length, leds.length, leds.map((q) => q.k)], [98, 96, [...Array(96).keys()]]);
  assert.deepEqual([leds[11].y === leds[0].y, leds[12].x === leds[0].x, leds[95].x > leds[0].x && leds[95].y > leds[0].y], [true, true, true], 'the first at the top left, twelve a row');
  assert.deepEqual(matrixLedAt(95), { x: leds[95].x, y: leds[95].y });
  for (const p of [art.l, art.on, ...Object.values(UNO_R4_WIFI_LEDS), ...leds]) assert.ok(p.x > 0 && p.x < a.w && p.y > 0 && p.y < a.h);
  assert.deepEqual([ledTip(ID), partTip(ID, 'TX'), partTip(ID, 'RX'), partTip(ID, 'matrix')], ['LED L (D13)', 'TX (P109)', 'RX (P110)', 'LED matrix, 12 x 8']);
  assert.doesNotMatch(art.art, /NaN|undefined/);
  for (const s of ['UNO R4', 'WIFI', 'BOOT', 'ESP32-S3', 'QWIIC', 'ESP', 'ICSP', 'OFF', 'VRTC', 'RA4M1']) assert.ok(art.art.includes(`>${s}<`), s);
  assert.notEqual(t('LED matrix, 12 x 8'), 'LED matrix, 12 x 8');
});

test('#10124 Show inside, the Uno R4s: the RA4M1\'s LQFP64 as its data sheet\'s, each header pin one of its pins, its LEDs, the WiFi\'s matrix; no wire over the chip or another pin\'s pad', () => {
  for (const id of ['uno-r4-minima', ID]) {
    const D = BOARD_PARTS.find((p) => p.type === id), w = mcuWiring(D), on = (pin) => w.wires.filter((x) => x.pin === pin).map((x) => x.name), a = BOARD_ART[id];
    assert.ok(hasMcuChip(D));
    assert.deepEqual([w.chip, w.pins.length], [{ device: 'R7FA4M1AB3CFM', package: 'LQFP64' }, 64]);
    for (const [n, name] of Object.entries({ 1: 'P400', 4: 'VBATT', 9: 'P213', 12: 'P411', 16: 'P407', 17: 'VSS_USB', 25: 'RES', 32: 'P300', 33: 'P108', 39: 'VCC', 48: 'P100', 49: 'P500', 56: 'AVCC0', 64: 'P000' })) assert.equal(w.pins[n - 1][0], name, `pin ${n}`);
    for (const p of mcuBoard(id).pins) assert.equal(w.wires.filter((x) => x.name === p).length, 1, `${id} ${p}`);
    assert.deepEqual([on('P101'), on('RES')], [['A4', 'SDA'], ['RESET', 'RESET button']]);
    if (id === ID) assert.deepEqual([on('P102'), on('P109'), on('P110'), on('VBATT'), MATRIX_PINS.map((p) => on(p).join())], [['D13', 'L'], ['TX', 'ESP32-S3 RXD'], ['ESP32-S3 TXD'], ['VRTC'], MATRIX_PINS.map((_, i) => `MATRIX ${i}`)]);
    else assert.deepEqual([on('P111'), on('P012'), on('P013'), on('P914')], [['D13', 'L'], ['TX'], ['RX'], ['USB D+']]);
    const r = MCU_CHIP[id].chip, pts = mcuPoints(D, w), paths = routeWires(r, w.wires.map((x, n) => ({ from: x.from, to: pts[n] })), MCU_LANES), bad = [];
    w.wires.forEach((x, n) => { for (let i = 1; i < paths[n].length; i++) {
      const [[ax, ay], [bx, by]] = [paths[n][i - 1], paths[n][i]], over = (x0, y0, x1, y1) => Math.min(ax, bx) < x1 && Math.max(ax, bx) > x0 && Math.min(ay, by) < y1 && Math.max(ay, by) > y0;
      if (over(r.x + 1, r.y + 1, r.x + r.w - 1, r.y + r.h - 1)) bad.push(`${x.pin} to ${x.name} over the chip`);
      for (const p of D.pins) { const px = a.pin1[0] + p.dx * a.pitch, py = a.pin1[1] + p.dy * a.pitch; if (p.name !== x.name && over(px - 3, py - 3, px + 3, py + 3)) bad.push(`${x.pin} to ${x.name} over ${p.name}`); }
    } });
    assert.deepEqual(bad, [], id);
  }
});

test('#10124 the MCP: a new project of the board, its Build, try_it with its matrix\'s picture in digits; its texts in Portuguese', { timeout: 300000 }, async () => {
  const tmp = await scratchEnv('silinx-uno-r4-wifi-mcp-');
  try {
    const { handle } = await import('../server/mcp.js');
    const P = await import('../server/projects.js');
    const { ok } = mcpTools(handle);
    await ok('new_project', { name: 'w', board: ID });
    const run = async () => {
      const n = { id: 'unor4wifi', kind: 'mcu', board: ID, firmware: 'unor4wifi/build/unor4wifi.hex' }, prog = nodeRa4m1(n, await P.fileTree('w'));
      const b = await buildRa4m1Node(n, prog, (f) => P.readFile('w', f), clangRun);
      assert.deepEqual([b.ok, b.warnings], [true, 0], b.error);
      await P.writeFile('w', prog.hex, b.hex);
      const s = (await ok('try_it', { project: 'w', bench: 'bench.circ.json', time_ns: 120e6 }));
      assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
      return s.text;
    };
    assert.match(await run(), /unor4wifi's board: LEDs off; matrix off; pins high/);
    await ok('write_file', { project: 'w', path: 'unor4wifi/main.c', text: SCAN([1, 0, 0x80000000]) });
    assert.match(await run(), /matrix 9000{8}0:(0{12}:){6}0{11}9; pins high/);
    const c = await ok('check_drawing', { project: 'w', file: 'bench.circ.json', inside: true });
    assert.match(c.text, /Inside unor4wifi \(Arduino Uno R4 WiFi\): R7FA4M1AB3CFM LQFP64/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  for (const f of UNO_R4_WIFI_FIDELITY) assert.notEqual(t(f.text), f.text, f.text);
});
