// The Raspberry Pi Pico's examples stopwatch-pico, clock-pico and lock-pico (#5874), in a file of their own (#6991: the
// others in test/processor-examples-pico.test.js, each file within a test file's 15 minutes): made with the MCP server and run
// as the Board Emulator runs them, their LEDs, their LCD and their warnings asserted (test/processor-examples-pico-lib.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ok, press, picoRuns } from './processor-examples-pico-lib.mjs';

const { made, emulate } = picoRuns({ create: a => ok('new_project_from_example', a), tryIt: a => ok('try_it', a) });   // (the tools' names here: scripts/related-tests.mjs chooses this file by them, #8675, #10022)

test('#5874 stopwatch-pico: BTN0 start / stop, BTN1 laps (LD0..LD7 their count), BTN3 recall, BTN2 clear', async () => {
  const p = await made('stopwatch-pico');
  assert.deepEqual(await emulate(p, 1800, [...press('BTN0', 700), ...press('BTN1', 1200), ['BTN1', 1400]]), [['LD1'], ['Time    01.08   ', 'Laps 02  running']]);
  assert.deepEqual(await emulate(p, 2000, [...press('BTN0', 700), ...press('BTN1', 1200), ...press('BTN0', 1400), ['BTN3', 1700]]), [['LD0'], ['Lap 01  00.50   ', 'Laps 01  stopped']]);
  assert.deepEqual(await emulate(p, 2000, [...press('BTN0', 700), ...press('BTN0', 1100), ['BTN2', 1600]]), [[], ['Time    00.00   ', 'Laps 00  stopped']]);
});

test('#5874 clock-pico: HH:MM, its colon blinking, the seconds on LD0..LD5, LD7 each second\'s first half; BTN3 / BTN2 hours / minutes + 1, BTN0 MM:SS, SW1 12-hour', async () => {
  const p = await made('clock-pico');
  assert.deepEqual(await emulate(p, 1300), [['LD0', 'LD7'], ['     00:00      ', '24-hour         ']]);
  assert.deepEqual(await emulate(p, 1500, [...press('BTN3', 700), ['BTN3', 900], ['BTN2', 1100]]), [['LD0', 'LD7'], ['     02:01      ', '24-hour         ']]);
  assert.deepEqual(await emulate(p, 1300, [['BTN0', 700]]), [['LD0', 'LD7'], ['     00:01      ', 'Minutes:seconds ']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 650], ...press('BTN3', 700), ...press('BTN3', 900), ['BTN3', 1100]]), [['LD0', 'LD7'], ['     03:00      ', '12-hour AM      ']]);
});

test('#5874 lock-pico: SW3..SW0 the digit (LD7..LD4), BTN0 Enter: 2 0 2 6 opens (LD0); a wrong one locks out 3 s (LD2)', async () => {
  const p = await made('lock-pico');
  assert.deepEqual(await emulate(p, 1000, [['SW0', 650], ['SW2', 650]]), [['LD4', 'LD6'], ['Code _ _ _ _    ', 'Digit 5         ']]);
  const code = [['SW1', 650], ...press('BTN0', 800), ['SW1', 1000, false], ...press('BTN0', 1100), ['SW1', 1300], ...press('BTN0', 1400), ['SW2', 1600], ...press('BTN0', 1700)];
  assert.deepEqual(await emulate(p, 3000, code), [['LD0', 'LD5', 'LD6'], ['Code 2 0 2 6    ', 'Open            ']]);
  assert.deepEqual(await emulate(p, 1500, [['SW0', 650], ...press('BTN0', 800)]), [['LD2', 'LD4'], ['Code 1 _ _ _    ', 'Wait 3 s        ']]);
});

