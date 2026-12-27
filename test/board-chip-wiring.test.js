// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's own chip under Show inside (#8225, core/board-chip-wiring.js): each board's I/O (its connectors' pins first,
// then its resources' pins, each package pin once), its chip (the project's device, else the board's), and the wires of
// a design's constraints, on real examples: blinky-fpga on the Basys2 (its top.ucf), the Nexys2, a Spartan-6 board (the
// Nexys3), an iCE40 board (the iCEBreaker) and an ECP5 board (the ULX3S), their constraints as the examples make them,
// each wire checked against the board's own description (core/boards.js); an Arduino (no FPGA) none; the lines the MCP
// says (insideLines), for the boards drawn so (BOARD_CHIP: the Spartan-3E boards); each drawn board's data: its chip inside
// its drawing, its points on it, a point for each of its I/O.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { BOARD_CHIP, boardChipType, boardIo, chipWiring, insideData, insideLines } from '../core/board-chip-wiring.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { BOARDS } from '../core/boards.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-board-chip-wiring-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}
const part = (board) => BOARD_PARTS.find((d) => d.board === board);
// (the board's own name for a package pin: a connector pin's, else its resource's, from core/boards.js and its part's pins)
function reference(board, loc) {
  const q = part(board).pins.find((x) => String(x.loc ?? '').toUpperCase() === loc);
  if (q) return q.name;
  for (const r of BOARDS.find((b) => b.id === board).resources) {
    const k = r.pins.findIndex((x) => String(x).toUpperCase() === loc);
    if (k >= 0) return `${r.name.toUpperCase()}${r.pins.length > 1 ? k : ''}`;
  }
  return null;
}

test('#8225 a board\'s I/O: its connectors\' pins first, then its parts\', each package pin once', () => {
  const io = boardIo(part('basys2'));
  assert.equal(io.length, 62);
  assert.deepEqual(io.slice(0, 2), [{ loc: 'B2', name: 'JA1', dir: 'inout', header: true }, { loc: 'A3', name: 'JA2', dir: 'inout', header: true }]);
  assert.equal(io.filter((x) => x.header).length, 16, 'JA, JB, JC, JD: 4 pins each');
  assert.deepEqual(io.find((x) => x.loc === 'M5'), { loc: 'M5', name: 'LED0', dir: 'out', res: 'led', k: 0 });
  assert.deepEqual(io.find((x) => x.loc === 'B8'), { loc: 'B8', name: 'MCLK', dir: 'in', res: 'mclk', k: 0 });
  assert.deepEqual(io.find((x) => x.loc === 'N13'), { loc: 'N13', name: 'DP', dir: 'out', res: 'dp', k: 0 });
  // (its UART's rx and tx on JA's pins: JA3 and JA2, once)
  assert.deepEqual(io.filter((x) => ['J3', 'A3'].includes(x.loc)).map((x) => x.name), ['JA2', 'JA3']);
  assert.equal(new Set(io.map((x) => x.loc)).size, io.length);
  for (const [b, n] of [['nexys2', 72], ['nexys3', 122], ['icebreaker', 30], ['ulx3s', 78]]) assert.equal(boardIo(part(b)).length, n, b);
  assert.deepEqual(boardIo(null), []);
});

test('#8225 a board\'s chip: its project\'s device, else its own; none for a board with no FPGA', () => {
  assert.equal(boardChipType('basys2'), 'chip:xc3s250e-cp132');
  assert.equal(boardChipType('basys2', { part: 'xc3s100e', package: 'cp132' }), 'chip:xc3s100e-cp132', 'a Basys2-100');
  assert.equal(boardChipType('nexys2'), 'chip:xc3s500e-fg320');
  assert.equal(boardChipType('nexys3'), 'chip:xc6slx16-csg324');
  assert.equal(boardChipType('icebreaker'), 'chip:ice40up5k-sg48');
  assert.equal(boardChipType('ulx3s'), 'chip:lfe5u-85f-cabga381');
  assert.equal(boardChipType('arduino-uno'), null);
  assert.equal(boardChipType('no-such-board'), null);
  assert.deepEqual(chipWiring(part('basys2'), null, { part: 'xc3s100e', package: 'cp132' }).chip, { type: 'chip:xc3s100e-cp132', device: 'XC3S100E', package: 'CP132' });
  assert.deepEqual(Object.keys(BOARD_CHIP), ['basys2', 'nexys2', 's3e-starter', 'papilio-one', 'nexys3', 'atlys', 'mimas-v2', 'cmod-s6', 'edge-spartan6', 'icebreaker', 'upduino', 'icestick', 'ulx3s', 'orangecrab', 'colorlight-i5',
    'tangnano9k', 'tangnano20k', 'tangnano4k', 'tangnano1k', 'tangprimer20k', 'tangprimer25k',
    'basys3', 'nexys-a7', 'arty-a7', 'cmod-a7', 'arty-s7', 'zybo-z7', 'arty-z7', 'pynq-z1', 'pynq-z2', 'cora-z7', 'boolean', 'urbana',
    's3-starter', 's3a-starter', 'elbert-v2', 'step-mxo2', 'machxo3-sk', 'crosslink-nx-evn', 'certus-nx-versa', 'gatemate-evb',
    'de10-lite', 'de0-cv', 'de0-nano', 'de1-soc', 'de10-nano', 'de2-115'], 'drawn so: every FPGA board');
});

test('#8225 blinky-fpga\'s Basys2: its 27 constrained pins wired, as its top.ucf says', () => {
  const ucf = fs.readFileSync(new URL('../examples/blinky-fpga/constraints/top.ucf', import.meta.url), 'utf8');
  const sig = Object.fromEntries([...ucf.matchAll(/NET "([^"]+)"\s+LOC = "(\w+)"/g)].map((m) => [m[2], m[1]]));
  const w = chipWiring(part('basys2'), sig);
  assert.equal(w.wires.length, 27);
  assert.equal(w.io.length - w.wires.length, 35);
  for (const x of w.wires) assert.equal(x.name, reference('basys2', x.loc), x.loc);
  assert.deepEqual(w.wires.find((x) => x.port === 'clk'), { loc: 'B8', name: 'MCLK', dir: 'in', res: 'mclk', k: 0, port: 'clk' });
  assert.deepEqual(w.wires.filter((x) => /^an/.test(x.port)).map((x) => `${x.port} ${x.name}`), ['an<0> AN0', 'an<1> AN1', 'an<2> AN2', 'an<3> AN3']);
  assert.deepEqual(chipWiring(part('basys2')).wires, [], 'no constraints known: no wire');
  assert.equal(chipWiring(part('arduino-uno') ?? { board: 'arduino-uno', pins: [] }), null);
});

test('#8225 blinky-fpga on the Nexys2, the Nexys3, the iCEBreaker and the ULX3S: each wire the board\'s own I/O', async () => {
  for (const [board, n] of [['nexys2', 27], ['nexys3', 27], ['icebreaker', 24], ['ulx3s', 27]]) {
    const name = `W${board}`;
    await call('new_project_from_example', { example: 'blinky-fpga', name, board });
    const r = await call('check_drawing', { project: name, file: 'bench.circ.json', inside: true });
    const pid = JSON.parse(await P.readFile(name, 'bench.circ.json')).parts.find((p) => p.type === `fpga-${board}`).id;
    const w = chipWiring(part(board), r.data.signals[pid]);
        assert.equal(w.wires.length, n, board);
    for (const x of w.wires) assert.equal(x.name, reference(board, x.loc), `${board} ${x.loc}`);
    assert.ok(w.wires.some((x) => x.res === 'led'), `${board}: its LEDs`);
    // (drawn so: the Nexys2's line, its data the same; not yet the others')
    if (BOARD_CHIP[board]) { assert.match(r.text, new RegExp(`^Inside ${board} \\(`, 'm'), board); assert.deepEqual(r.data.inside[pid].wires, w.wires); }
    else { assert.doesNotMatch(r.text, /^Inside /m, board); assert.deepEqual(r.data.inside, {}); }
  }
});

test('#8225 the lines the MCP says: blinky-fpga\'s Basys2 bench; an Arduino bench its fixed wiring', async () => {
  await call('new_project_from_example', { example: 'blinky-fpga', name: 'Wb' });
  const m = JSON.parse(await P.readFile('Wb', 'bench.circ.json'));
  const pid = m.parts.find((p) => p.type === 'fpga-basys2').id;
  const r = await call('check_drawing', { project: 'Wb', file: 'bench.circ.json' });
  const sys = { nodes: [{ id: 'basys2', device: { part: 'xc3s100e', package: 'cp132' } }] };
  const [line] = insideLines(m, r.data.signals, sys);
  assert.match(line, /^Inside basys2 \(Digilent Basys2\): XC3S100E CP132, its pins wired to the board's I\/O: F12 → AN0 \(an<0>\), /);
  assert.match(line, /B8 → MCLK \(clk\), N13 → DP \(dp\), M5 → LED0 \(led<0>\), /);
  assert.match(line, /; 35 of the board's I\/O with no port$/);
  assert.deepEqual(Object.keys(insideData(m, r.data.signals)), [pid]);
  assert.deepEqual(insideLines(m, {}), ['Inside basys2 (Digilent Basys2): XC3S250E CP132, no pin wired: no port on the board\'s I/O (its constraints)']);
  await call('new_project_from_example', { example: 'blinky-arduino', name: 'Wa' });
  const ra = await call('check_drawing', { project: 'Wa', file: 'bench.circ.json', inside: true });
  assert.match(ra.text, /^Inside uno \(Arduino Uno\): ATMEGA328P PDIP28, its pins wired by the board: PC6 → RESET, RESET button; PD0 → D0, 16U2 TX; /m);
  assert.match(ra.text, /; PB5 → D13, L; AVCC → 5V; AREF → AREF; PC0 → A0; .*; PC4 → A4, SDA; PC5 → A5, SCL$/m);
  assert.deepEqual(ra.data.warnings, []);
  assert.deepEqual(Object.values(ra.data.inside).map((w) => [w.chip.device, w.chip.package, w.wires.length]), [['ATMEGA328P', 'PDIP28', 33]]);
});

test('#8225 each board drawn with its chip: its chip and its points on its drawing, a point for each of its I/O', async () => {
  const { BOARD_ART } = await import('../core/circuit-boards.js');
  const { chipPads } = await import('../core/board-chip-route.js');
  // (the parts the Board Emulator places, each by its resource: their points by their resource's offset)
  const PLACED = /^(led|sw|btn.*|an|ledg_n|ledr_n|rgb_n|led_n|rst_n|dip_n|led_dock|cpu_resetn|ck_rst|dip|ledg)$/;
  for (const [id, c] of Object.entries(BOARD_CHIP)) {
    const a = BOARD_ART[id], r = c.chip, inArt = (x, y) => x >= 0 && y >= 0 && x <= a.w && y <= a.h;
    assert.ok(inArt(r.x, r.y) && inArt(r.x + r.w, r.y + r.h), `${id}: its chip on its drawing`);
    assert.ok(chipPads(boardChipType(id), r).pins.size > 0, `${id}: its package's pins`);
    for (const [k, p] of Object.entries(c.points)) {
      if (p.x != null) assert.ok(inArt(p.x, p.y), `${id} ${k}: on its drawing`);
      else assert.match(k, PLACED, `${id} ${k}: a placed part's`);
      // (a placed part's lanes may be a function of its index, its k-th part's lanes)
      const vias = typeof p.via === 'function' ? [0, 7, 15].flatMap((i) => p.via(i)) : p.via ?? [];
      for (const v of vias) assert.ok(Number.isFinite(v.v), `${id} ${k}: its lanes`);
    }
    const missing = boardIo(part(id)).filter((x) => !x.header && !c.points[`${x.res} ${x.k}`] && !(PLACED.test(x.res) && c.points[x.res])).map((x) => x.name);
    assert.deepEqual(missing, [], `${id}: a point for each of its I/O`);
  }
});

test('#8225 blinky-fpga on every FPGA board: each one\'s wires, the MCP\'s line', async () => {
  for (const [board, n, free] of [['nexys2', 27, 45], ['s3e-starter', 27, 44], ['papilio-one', 27, 24],
    ['nexys3', 27, 95], ['atlys', 27, 51], ['mimas-v2', 27, 52], ['cmod-s6', 27, 26], ['edge-spartan6', 27, 65],
    ['icebreaker', 24, 6], ['upduino', 27, 10], ['icestick', 24, 11], ['ulx3s', 27, 51], ['orangecrab', 22, 4], ['colorlight-i5', 27, 72],
    ['tangnano9k', 27, 29], ['tangnano20k', 27, 12], ['tangnano4k', 27, 12], ['tangnano1k', 27, 2], ['tangprimer20k', 27, 23], ['tangprimer25k', 27, 42],
    ['basys3', 27, 69], ['nexys-a7', 27, 74], ['arty-a7', 27, 81], ['cmod-a7', 27, 35], ['arty-s7', 27, 25], ['zybo-z7', 27, 21],
    ['arty-z7', 27, 20], ['pynq-z1', 27, 20], ['pynq-z2', 27, 40], ['boolean', 27, 74], ['urbana', 27, 64],
    ['s3-starter', 27, 18], ['s3a-starter', 27, 85], ['elbert-v2', 27, 59], ['step-mxo2', 27, 20], ['machxo3-sk', 27, 21], ['gatemate-evb', 27, 21],
    ['de10-lite', 27, 113], ['de0-cv', 27, 130], ['de0-nano', 27, 76], ['de1-soc', 27, 144], ['de10-nano', 27, 79], ['de2-115', 27, 169]]) {
    const name = `S${board}`;
    await call('new_project_from_example', { example: 'blinky-fpga', name, board });
    const r = await call('check_drawing', { project: name, file: 'bench.circ.json', inside: true });
    const line = r.text.split('\n').find((l) => l.startsWith('Inside '));
    assert.match(line, new RegExp(`its pins wired to the board's I/O: .*; ${free} of the board's I/O with no port$`), board);
    assert.equal(Object.values(r.data.inside)[0].wires.length, n, board);
    for (const x of Object.values(r.data.inside)[0].wires) assert.equal(x.name, reference(board, x.loc), `${board} ${x.loc}`);
  }
});

test('#8225 the 7-series boards\' channels: each LED down its own lane, the farthest of each side on the first lane', async () => {
  const { XC7_CHIPS } = await import('../core/board-chip-xc7.js');
  // (the Basys 3's LEDs: LD0..LD3 right of the channel by its buttons, LD4..LD15 left of it)
  const via = XC7_CHIPS.basys3.points.led.via, at = Array.from({ length: 16 }, (_, k) => via(k));
  assert.deepEqual(at[0], [{ v: 632 }, { v: 390 }], 'LD0, the farthest right: the channel\'s rightmost lane, the first');
  assert.deepEqual(at[15], [{ v: 632 - 1.2 * 15 }, { v: 390 }], 'LD15, the farthest left: the first lane too');
  assert.equal(new Set(at.map(([x]) => x.v)).size, 16, 'each LED its own lane down the channel');
  for (let k = 1; k < 4; k++) assert.ok(at[k][1].v > at[k - 1][1].v, `LD${k} under LD${k - 1}`);
  for (let k = 4; k < 15; k++) assert.ok(at[k][1].v > at[k + 1][1].v, `LD${k} under LD${k + 1}`);
});
