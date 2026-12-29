// The Explorer 16/32's examples' behaviour (#5874, #11044), the same tests with each of its modules: the PIC24's
// (test/processor-examples.test.js), the dsPIC33's (test/processor-examples-dspic33.test.js) and the PIC32's
// (test/processor-examples-pic32.test.js, #11103), their LEDs, their LCD and
// their buttons at the same times. A run longer than simulate's 10 s on the node and its board themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { ROOT } from './server-helpers.js';
import { exampleBuild } from './xc16-example-build.mjs';
import { Pic32Explorer1632 } from '../packages/silinx-pic24/src/pic32/index.js';

const EX = name => path.join(ROOT, 'examples', name);
const LEDS = ['D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10'];
const bits = (n, from = 0) => LEDS.filter((_, i) => i >= from && ((n >> (i - from)) & 1));

/** The five examples' tests: `suffix` theirs (pic24), `id` their node's (its folder), `Node` and `Board` its emulator's,
 *  `made(example)` a project made from one ({ name, sys }), `ok(tool, args)` the MCP's call, `issue` the tests' own, `build(folder)` its program built ({ hex }). */
export function explorerExampleTests({ issue, suffix, id, Node, Board, made, ok, build = exampleBuild }) {
  // the Explorer 16/32 emulated to `ms` (the Board Emulator's run: simulate with controls), [control, at ms, on | value]
  // each: its LEDs lit, its LCD's rows; no warning nor error
  async function emulate(p, ms, controls = []) {
    const s = await ok('try_it', { project: p.name, bench: p.sys, time_ns: ms * 1e6, controls: controls.map(([control, at, v = true]) => ({ node: id, control, at_ns: at * 1e6, ...(typeof v === 'number' ? { value: v } : { on: v }) })) });
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
    const b = s.data.boards[id];
    return { leds: Object.entries(b.leds).filter(([, v]) => v > 0.5).map(([d]) => d), lcd: b.lcd };
  }
  // the example's firmware on the PIC24 node and its board themselves, for a run of any length: at(ms) runs it to ms,
  // press / release a button, leds(), lcd()
  async function onBoard(name) {
    const node = new Node({ hex: (await build(path.join(EX(name), id))).hex });
    const board = Board === Pic32Explorer1632 ? new Board(node) : new Board(node.device);
    let t = 0;
    const b = {
      at(ms) { node.run(node.time + (ms - t) * 1e9); t = ms; return b; },
      press(x) { board.press(x); return b; },
      release(x) { board.release(x); return b; },
      leds: () => Object.entries(board.leds()).filter(([, on]) => on).map(([d]) => d),
      lcd: () => board.lcd.lines(),
    };
    return b;
  }

  test(`${issue} blinky-${suffix}: the knight rider on D3..D10, a step every 320 ms, counted on the LCD; S3 the binary counter, S4 / S6 faster / slower`, { timeout: 300000 }, async () => {
    const p = await made(`blinky-${suffix}`);
    for (const [ms, led, steps] of [[100, 'D3', 0], [400, 'D4', 1], [2400, 'D10', 7], [2700, 'D9', 8]]) {
      assert.deepEqual(await emulate(p, ms), { leds: [led], lcd: ['Knight rider    ', `Steps ${String(steps).padStart(4, '0')}  sp 5`] }, `${ms} ms`);
    }
    // (S3: the steps in binary; 3 steps at 1 s)
    assert.deepEqual(await emulate(p, 1000, [['S3', 500]]), { leds: bits(3), lcd: ['Binary counter  ', 'Steps 0003  sp 5'] });
    // (S4 twice: speed 3, a step every 80 ms from then on; S6: slower)
    assert.equal((await emulate(p, 600, [['S4', 100], ['S4', 200, false], ['S4', 300]])).lcd[1], 'Steps 0005  sp 3');
    assert.equal((await emulate(p, 300, [['S6', 100]])).lcd[1], 'Steps 0000  sp 6');
  });

  test(`${issue} traffic-${suffix}: the cars' green until S3; yellow, all red, walk (the seconds left to cross), walk blinking, all red, green again; S6 night`, { timeout: 300000 }, async () => {
    const p = await made(`traffic-${suffix}`);
    const CARS = ['D4', 'D8'], BLANK = '                ';
    assert.deepEqual(await emulate(p, 7000), { leds: CARS, lcd: ['Cars: green     ', BLANK] }, 'no request: the cars keep their green');
    // (a request at 1 s: the cars' green to 5 s, yellow to 7 s, all red to 8 s, walk from 8 s: 8 - its seconds left)
    assert.deepEqual(await emulate(p, 6000, [['S3', 1000]]), { leds: ['D4', 'D9'], lcd: ['Cars: yellow    ', BLANK] });
    assert.deepEqual(await emulate(p, 7500, [['S3', 1000]]), { leds: ['D4', 'D10'], lcd: ['All red         ', BLANK] });
    assert.deepEqual(await emulate(p, 9500, [['S3', 1000]]), { leds: ['D3', 'D10'], lcd: ['Walk            ', 'Cross: 7 s      '] });
    // (the rest, past simulate's 10 s, on the board itself: the green blinking 13 to 16 s (2 Hz: on in each second's first
    // and third quarter), all red to 17 s, the cars' green from 17 s)
    const b = (await onBoard(`traffic-${suffix}`)).at(1000).press('S3').at(1100).release('S3');
    const seen = ms => { b.at(ms); return [b.leds(), b.lcd()]; };
    assert.deepEqual(seen(13100), [['D3', 'D10'], ['Walk: hurry     ', 'Cross: 3 s      ']]);
    assert.deepEqual(seen(13400), [['D10'], ['Walk: hurry     ', 'Cross: 3 s      ']]);
    assert.deepEqual(seen(15600), [['D3', 'D10'], ['Walk: hurry     ', 'Cross: 1 s      ']]);
    assert.deepEqual(seen(16500), [['D4', 'D10'], ['All red         ', BLANK]]);
    assert.deepEqual(seen(17500), [CARS, ['Cars: green     ', BLANK]]);
    // (night: the cars' yellow flashing, the pedestrians' lamps off; S6 again: the cars' green)
    assert.deepEqual(await emulate(p, 3250, [['S6', 100]]), { leds: ['D9'], lcd: ['Night           ', BLANK] });
    assert.deepEqual((await emulate(p, 3000, [['S6', 100]])).leds, []);
    assert.deepEqual(await emulate(p, 3000, [['S6', 100], ['S6', 200, false], ['S6', 300]]), { leds: CARS, lcd: ['Cars: green     ', BLANK] });
  });

  test(`${issue} stopwatch-${suffix}: S3 start / stop, S4 laps (D3..D9 their count), S5 recall, S6 clear when stopped`, { timeout: 300000 }, async () => {
    const p = await made(`stopwatch-${suffix}`);
    const D = l => l.filter(d => d !== 'D10');   // (D10: RA7, S5's input here, lit by its pull-up while S5 is up: #5880)
    const run = async (ms, controls) => { const e = await emulate(p, ms, controls); return [D(e.leds), e.lcd]; };
    const LAPS = [['S3', 100], ['S4', 600], ['S4', 800, false], ['S4', 1000]];
    assert.deepEqual(await run(500, []), [[], ['Time    00.00   ', 'Laps 00  stopped']]);
    assert.deepEqual(await run(1300, [['S3', 100]]), [[], ['Time    01.20   ', 'Laps 00  running']]);
    assert.deepEqual(await run(1300, LAPS), [bits(2), ['Time    01.20   ', 'Laps 02  running']]);
    // (recalled: lap 1, its time 0.50 s; S3: back to the running time)
    assert.deepEqual(await run(2000, [...LAPS, ['S5', 1500]]), [bits(1), ['Lap 01  00.50   ', 'Laps 02  running']]);
    assert.deepEqual(await run(2000, [...LAPS, ['S5', 1500], ['S3', 1600, false], ['S3', 1700]]), [bits(2), ['Time    01.90   ', 'Laps 02  running']]);
    // (stopped at 0.6 s, then cleared)
    assert.deepEqual(await run(1200, [['S3', 100], ['S3', 500, false], ['S3', 600]]), [[], ['Time    00.50   ', 'Laps 00  stopped']]);
    assert.deepEqual(await run(2000, [['S3', 100], ['S3', 500, false], ['S3', 600], ['S6', 1500]]), [[], ['Time    00.00   ', 'Laps 00  stopped']]);
  });

  test(`${issue} clock-${suffix}: HH:MM, its colon blinking; the seconds on D3..D8, D9 each second's first half; S3 / S4 hours / minutes + 1, S6 the seconds to 0, S5 MM:SS`, { timeout: 300000 }, async () => {
    const p = await made(`clock-${suffix}`);
    const D = l => l.filter(d => d !== 'D10');   // (D10: RA7, S5's input, its pull-up: #5880)
    const run = async (ms, controls = []) => { const e = await emulate(p, ms, controls); return [D(e.leds), e.lcd]; };
    assert.deepEqual(await run(2300), [[...bits(2), 'D9'], ['     00:00      ', ' Hours:minutes  ']]);
    assert.deepEqual(await run(2700), [bits(2), ['     00 00      ', ' Hours:minutes  ']]);
    assert.deepEqual(await run(1300, [['S3', 100], ['S3', 200, false], ['S3', 300], ['S4', 500]]), [[...bits(1), 'D9'], ['     02:01      ', ' Hours:minutes  ']]);
    assert.deepEqual(await run(2300, [['S5', 100]]), [[...bits(2), 'D9'], ['     00:02      ', 'Minutes:seconds ']]);
    assert.deepEqual(await run(1300, [['S6', 900]]), [['D9'], ['     00:00      ', ' Hours:minutes  ']]);
    // (on the board itself: 23 hours and 59 minutes set, then a minute: 00:00)
    const b = await onBoard(`clock-${suffix}`);
    for (let k = 0; k < 23; k++) b.at(100 + 200 * k).press('S3').at(200 + 200 * k).release('S3');
    for (let k = 0; k < 59; k++) b.at(5000 + 200 * k).press('S4').at(5100 + 200 * k).release('S4');
    b.at(17200);   // (in a second's first half: the colon lit)
    assert.equal(b.lcd()[0], '     23:59      ');
    b.at(17200 + 60000);
    assert.equal(b.lcd()[0], '     00:00      ');
  });

  test(`${issue} lock-${suffix}: R6 the digit, S3 Enter: 2 0 2 6 opens; a wrong one locks out 3 s, then 6 s; the third the alarm until reset; S6 Clear`, { timeout: 300000 }, async () => {
    const p = await made(`lock-${suffix}`);
    const digit = d => (d + 0.5) / 10;   // (R6's travel for the digit d)
    const enter = ds => ds.flatMap((d, i) => [['R6', 300 + 400 * i, digit(d)], ['S3', 400 + 400 * i], ['S3', 500 + 400 * i, false]]);
    assert.deepEqual(await emulate(p, 200, [['R6', 5, digit(5)]]), { leds: bits(5, 4), lcd: ['Code _ _ _ _    ', 'Digit 5         '] });
    assert.deepEqual(await emulate(p, 2000, enter([2, 0, 2])), { leds: bits(2, 4), lcd: ['Code 2 0 2 _    ', 'Digit 2         '] });
    assert.deepEqual(await emulate(p, 2000, enter([2, 0, 2, 6])), { leds: ['D3', ...bits(6, 4)], lcd: ['Code 2 0 2 6    ', 'Open            '] });
    assert.deepEqual(await emulate(p, 2500, [...enter([2, 0, 2, 6]), ['S6', 2000]]), { leds: bits(6, 4), lcd: ['Code _ _ _ _    ', 'Digit 6         '] });
    // (a wrong digit: locked out 3 s, the seconds left shown; then a new code)
    assert.deepEqual(await emulate(p, 1000, enter([9])), { leds: ['D5', ...bits(9, 4)], lcd: ['Code 9 _ _ _    ', 'Wait 3 s        '] });
    assert.deepEqual(await emulate(p, 4000, enter([9])), { leds: bits(9, 4), lcd: ['Code _ _ _ _    ', 'Digit 9         '] });
    // (on the board itself, R6 at its middle, 5: a wrong first digit each time; the second locks out 6 s, the third
    // sounds the alarm, until reset)
    const b = await onBoard(`lock-${suffix}`);
    const typed = ms => b.at(ms).press('S3').at(ms + 100).release('S3');
    typed(300).at(1500);
    assert.equal(b.lcd()[1], 'Wait 2 s        ');
    typed(3500).at(4000);
    assert.equal(b.lcd()[1], 'Wait 6 s        ');
    b.at(9400);
    assert.equal(b.lcd()[1], 'Wait 1 s        ');
    typed(9600).at(10000);
    assert.deepEqual([b.lcd()[1], b.leds().filter(d => ['D3', 'D4', 'D5'].includes(d))], ['ALARM           ', ['D4', 'D5']]);
    b.at(30000);
    assert.equal(b.lcd()[1], 'ALARM           ', 'until reset');
  });
}
