// The PICDEMs' examples (#10325, core/examples.js PROCESSOR_EXAMPLES.pic16): the FPGA examples' designs in C on the PICDEM
// 2 Plus (its LCD, D3..D5, S2, S3, R16, its buzzer) and on the PICDEM 4 (D8, D10, D12, D14, S1, S3; no stopwatch nor clock: it
// has no display here), built by Silinx's PIC16 C compiler with no warning. Each made with the MCP server, checked and tried on
// its board (try_it), and run on silinx-pic24's own board, for as long as its behaviour takes: LEDs, LCD, buzzer, no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { PROCESSOR_EXAMPLES, exampleBoardOf, exampleBoardType } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { mcuBoard, readBenchModel } from '../core/bench-doc.js';
import { nodePic16 } from '../core/bench-plan.js';
import { buildPic16Node } from '../core/pic16-device-build.js';
import { Pic16Node, Picdem2Plus, Picdem4, PICDEM_4, device } from '../packages/silinx-pic24/src/pic16/index.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-picdem-examples-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function ok(name, args) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError ?? false, false, r.content[0].text);
  return { text: r.content[0].text, data: unlabelled(r.structuredContent) };
}
const EX = (ex) => path.join(ROOT, 'examples', ex), BENCH = 'bench/bench.circ.json';
const filesOf = (ex, n) => Object.fromEntries(fs.readdirSync(path.join(EX(ex), n)).map((f) => [`${n}/${f}`, fs.readFileSync(path.join(EX(ex), n, f), 'utf8')]));
const nodeOf = (ex) => readBenchModel(fs.readFileSync(path.join(EX(ex), BENCH), 'utf8'), { path: BENCH }).system.nodes.find((n) => n.kind === 'mcu');
async function build(ex) {
  const n = nodeOf(ex), files = filesOf(ex, n.id);
  return buildPic16Node(n, nodePic16(n, Object.keys(files)), async (f) => files[f]);
}
// the example on its board, run to `at(ms)`: press / release a button, turn a potentiometer; its LEDs lit, its LCD's rows
async function onBoard(ex) {
  const { hex } = await build(ex), big = /2plus$/.test(ex);
  const node = new Pic16Node(big ? { hex, fosc: 4e6 } : { device: device.PIC16F628A, hex, fosc: PICDEM_4.fosc });
  const board = big ? new Picdem2Plus(node.mcu) : new Picdem4(node.mcu);
  let t = 0;
  const b = {
    at(ms) { node.run(node.time + (ms - t) * 1e9); t = ms; return b; },
    on(ms) { return b.at(t + ms); },
    tap(x) { board.press(x); b.on(40); board.release(x); return b.on(40); },
    turn(v) { board.setPotentiometer(v); return b; },
    leds: () => Object.entries(board.leds()).filter(([, on]) => on).map(([d]) => d),
    lcd: () => board.lcd.lines().map((l) => l.trimEnd()),
    log: () => node.mcu.cpu.log.map((e) => e.text),
    buzz: () => node.mcu.ports.driven.get('RC2'),
  };
  return b;
}

test('#10325 the PICDEMs\' examples: single device projects of the board alone, their helpers the same in each; built by Silinx\'s compiler, no warning; made, checked and tried by the MCP', async () => {
  assert.deepEqual(PROCESSOR_EXAMPLES.pic16, ['blinky-picdem2plus', 'traffic-picdem2plus', 'stopwatch-picdem2plus', 'clock-picdem2plus', 'lock-picdem2plus', 'blinky-picdem4', 'traffic-picdem4', 'lock-picdem4']);
  for (const ex of PROCESSOR_EXAMPLES.pic16) {
    const [name, board] = ex.split('-'), n = board === 'picdem2plus' ? 'pic16' : 'picdem4', pj = JSON.parse(fs.readFileSync(path.join(EX(ex), 'silinx.json'), 'utf8'));
    assert.deepEqual([exampleBoardOf(ex), exampleBoardType(ex), pj.name, oneDevice(pj), pj.board, pj.top], [board, 'pic16', ex, true, board, ''], ex);
    const node = nodeOf(ex), files = filesOf(ex, n), first = `blinky-${board}`;
    assert.deepEqual([node.id, node.board, node.firmware, Object.keys(files)], [n, board, `${n}/build/${name}.hex`, [`${n}/${name}.c`, `${n}/picdem.c`, `${n}/picdem.h`].sort()], ex);
    for (const f of ['picdem.c', 'picdem.h']) assert.equal(files[`${n}/${f}`], filesOf(first, n)[`${n}/${f}`], `${ex}: ${f}`);
    const r = await build(ex);
    assert.deepEqual([r.ok, r.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), r.lines[0]], [true, [], `${n}: its program (2 C file(s) of ${n}/) for the ${mcuBoard(board).mcu} (${mcuBoard(board).name}), by Silinx's PIC16 C compiler.`], ex);
    await ok('new_project_from_example', { example: ex, name: ex });
    const syntax = await ok('check_syntax', { project: ex });
    assert.doesNotMatch(syntax.text, /WARNING|ERROR/, ex);
    const c = await ok('check_drawing', { project: ex, file: 'bench.circ.json' });
    assert.deepEqual([c.data.errors, c.data.warnings], [[], []], ex);
    const s = await ok('try_it', { project: ex, bench: 'bench.circ.json', time_ns: 100e6, controls: [] });
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  }
});

test('#10325 blinky: the knight rider, a step each 320 ms; the binary counter; faster', async () => {
  const b = (await onBoard('blinky-picdem2plus')).at(200);
  assert.deepEqual([b.leds(), b.lcd()], [['D3'], ['Knight rider', 'Steps 0000  sp 5']]);
  const seen = [1, 2, 3, 4].map(() => b.on(320).leds().join());
  assert.deepEqual([seen, b.lcd()[1]], [['D4', 'D5', 'D4', 'D3'], 'Steps 0004  sp 5']);
  b.tap('S2').on(320);
  assert.deepEqual([b.lcd(), b.leds()], [['Binary counter', 'Steps 0005  sp 5'], ['D3', 'D5']]);
  b.tap('S3');
  assert.equal(b.lcd()[1], 'Steps 0006  sp 4');
  for (let i = 0; i < 5; i++) b.tap('S3');
  assert.match(b.lcd()[1], /sp 7$/);
  assert.deepEqual(b.log(), []);
  const c = (await onBoard('blinky-picdem4')).at(100);
  assert.deepEqual([c.leds(), ...[1, 2, 3, 4].map(() => c.on(320).leds())], [['D8'], ['D10'], ['D12'], ['D14'], ['D12']]);
  c.tap('S1').on(260);
  assert.deepEqual([c.leds(), c.log()], [['D8', 'D12'], []]);
});

test('#10325 traffic: the cars\' green until the button; yellow, all red, walk, its green blinking, all red, green again; night', async () => {
  for (const [ex, cross, G, Y, R, W] of [['traffic-picdem2plus', 'S2', 'D3', 'D4', 'D5', 'D2'], ['traffic-picdem4', 'S1', 'D8', 'D10', 'D12', 'D14']]) {
    const b = (await onBoard(ex)).at(7000), lit = (...l) => l.sort((x, y) => x.slice(1) - y.slice(1)), leds = () => lit(...b.leds());
    assert.deepEqual(leds(), [G], ex);
    b.tap(cross).on(920);
    const at = [leds()];
    for (const ms of [1500, 1000, 4000]) at.push((b.on(ms), leds()));
    assert.deepEqual(at, [[Y], [R], lit(R, W), lit(R, W)], ex);
    if (b.lcd && ex.endsWith('plus')) assert.deepEqual(b.lcd(), ['Walk', 'Cross: 4 s']);
    const blink = new Set();
    b.on(700);
    for (let i = 0; i < 8; i++) blink.add((b.on(250), leds()).join());
    assert.deepEqual([...blink].sort(), [[R].join(), lit(R, W).join()].sort(), ex);
    assert.deepEqual((b.on(1000), leds()), [R], ex);
    assert.deepEqual((b.on(1500), leds()), [G], ex);
    if (ex.endsWith('plus')) b.turn(0.05); else b.tap('S3');
    const night = new Set();
    for (let i = 0; i < 8; i++) night.add((b.on(250), leds()).join());
    assert.deepEqual([...night].sort(), ['', Y], ex);
    if (ex.endsWith('plus')) { assert.equal(b.lcd()[0], 'Night'); b.turn(0.5).on(50); assert.equal(b.lcd()[0], 'Cars: green'); }
    assert.deepEqual(b.log(), [], ex);
  }
});

test('#10325 stopwatch: its hundredths, its laps, cleared when stopped', async () => {
  const b = (await onBoard('stopwatch-picdem2plus')).at(200);
  assert.deepEqual([b.lcd(), b.leds()], [['00.00    stopped', 'No laps'], []]);
  b.tap('S2').on(1420).tap('S3');
  const lap = /^Lap 01 {2}(\d\d)\.(\d\d)$/.exec(b.lcd()[1]);
  assert.ok(lap && Math.abs(+(lap[1] + lap[2]) - 148) <= 3, b.lcd()[1]);
  assert.deepEqual([b.leds(), / {4}running$/.test(b.lcd()[0])], [['D3'], true]);
  b.on(900).tap('S3').tap('S2');
  const stopped = b.lcd();
  assert.deepEqual([b.leds(), stopped[1].slice(0, 6), b.on(500).lcd()], [['D4'], 'Lap 02', stopped]);
  b.tap('S3');
  assert.deepEqual([b.lcd(), b.leds(), b.log()], [['00.00    stopped', 'No laps'], [], []]);
});

test('#10325 clock: each second the watch crystal\'s; the hours and the minutes set, past 59 and 23', async () => {
  const b = (await onBoard('clock-picdem2plus')).at(300);
  assert.deepEqual([b.lcd()[0], b.leds()], ['    00:00:00', ['D3']]);
  assert.deepEqual(b.on(600).leds(), []);
  assert.equal(b.on(9400).lcd()[0], '    00:00:10');
  b.tap('S3');
  assert.equal(b.lcd()[0], '    00:01:00');
  for (let i = 0; i < 23; i++) b.tap('S2');
  assert.match(b.lcd()[0], /^ {4}23:01:0\d$/);
  for (let i = 0; i < 58; i++) b.tap('S3');
  assert.equal(b.lcd()[0], '    23:59:00');
  // (its last tap's 80 ms gone: 60 s and a little more)
  assert.equal(b.on(59500).lcd()[0], '    23:59:59');
  assert.equal(b.on(1000).lcd()[0], '    00:00:00');
  assert.deepEqual(b.log(), []);
});

test('#10325 lock on the PICDEM 2 Plus: 2 0 2 6 opens; a wrong one 3 s, the next 6 s, the third the alarm and its buzzer until the reset', async () => {
  const b = (await onBoard('lock-picdem2plus')).at(200), enter = (d) => b.turn((d + 0.5) / 10).on(50).tap('S2');
  enter(2); enter(0);
  assert.deepEqual([b.lcd(), b.leds()], [['Code 2 0 _ _', 'Digit 0'], []]);
  enter(2); enter(6);
  assert.deepEqual([b.lcd(), b.leds()], [['Code 2 0 2 6', 'Open'], ['D3']]);
  b.tap('S3');
  assert.deepEqual([b.lcd(), b.leds()], [['Code _ _ _ _', 'Digit 6'], []]);
  enter(9);
  assert.deepEqual([b.lcd(), b.leds()], [['Code 9 _ _ _', 'Wait 3 s'], ['D5']]);
  assert.equal(b.on(3000).lcd()[1], 'Digit 9');
  enter(2); enter(1);
  assert.equal(b.lcd()[1], 'Wait 6 s');
  assert.equal(b.on(6000).lcd()[1], 'Digit 1');
  assert.equal(b.buzz(), 0);
  enter(1);
  assert.deepEqual([b.lcd(), b.leds()], [['Code 1 _ _ _', 'ALARM'], ['D4', 'D5']]);
  const heard = new Set();
  for (let i = 0; i < 20; i++) heard.add((b.on(0.3), b.buzz()));
  assert.deepEqual([[...heard].sort(), b.tap('S3').lcd()[1]], [[0, 1], 'ALARM']);
  b.tap('S1').on(200);
  assert.deepEqual([b.lcd(), b.leds(), b.log()], [['Code _ _ _ _', 'Digit 1'], [], []]);
});

test('#10325 lock on the PICDEM 4: its code in the data EEPROM; the digit in binary, open, locked out, the alarm on four LEDs', async () => {
  const b = (await onBoard('lock-picdem4')).at(100), enter = (d) => { for (let i = 0; i < d; i++) b.tap('S1'); return b.tap('S3'); };
  const seen = (ms, n) => { const s = new Set(); for (let i = 0; i < n; i++) s.add((b.on(ms), b.leds().length)); return [...s].sort(); };
  for (let i = 0; i < 9; i++) b.tap('S1');
  assert.deepEqual(b.leds(), ['D8', 'D14']);
  b.tap('S1');
  assert.deepEqual(b.leds(), []);
  enter(2); enter(0); enter(2); enter(6);
  assert.equal(b.leds().length, 4);
  assert.deepEqual(b.tap('S3').leds(), []);
  enter(1);
  assert.deepEqual(seen(250, 8), [0, 1]);
  assert.deepEqual(b.on(1200).leds(), []);
  enter(3);
  assert.deepEqual(seen(500, 10), [0, 1]);
  assert.deepEqual(b.on(1200).leds(), []);
  enter(1);
  assert.deepEqual(seen(50, 40), [0, 4]);
  assert.deepEqual((b.tap('S2'), b.on(100), [b.leds(), b.log()]), [[], []]);
});
