// The examples' test benches whatever the board or bench a project is made for (#8122): New Project writes a board's clock
// and levels as the defaults of its top's generics (core/board-generics.js: CLK_HZ, BTN_LOW, SW_LOW, LED_LOW, LED_COUNT, AN_LOW; a bare chip's
// bench its parts' levels, active high, core/chip-bench.js BENCH_LEVELS), so each test bench sets those it relies on in
// its instance (its clock's frequency, the levels it drives and reads). Here every example whose top takes them runs its
// test bench with each of those defaults another board's: a 100 MHz clock (the Basys 3's, the Mimas V2's) or a 12 MHz one
// (the iCEBreaker's), active-low buttons and switches (the Numato boards'), active-low LEDs (the Tang Nano 9K's own, #8481), six of them (the Tang Nano 20K's, #10321),
// active-high digit enables (the EDGE Spartan 6's, a bench's): it passes, with no warning. (lock-fpga on a bare XC6SLX4 failed: "after reset: the digit enables are
// 1000"; vga-fpga on the Basys 3: "the frame, left at (0, 1) of frame 0: wrong colour".)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setGenericDefaults, topFileOf } from '../core/board-generics.js';
import { EXAMPLES, example, runTestbench } from './examples-lib.mjs';

const OTHER = { BTN_LOW: true, SW_LOW: true, LED_LOW: true, LED_COUNT: 6, AN_LOW: false };
const CLOCKS = [100_000_000, 12_000_000];

for (const name of EXAMPLES) {
  const ex = example(name), f = topFileOf(ex.sources, ex.project.top);
  for (const hz of CLOCKS) {
    const top = f && setGenericDefaults(f.text, f.lang, { CLK_HZ: hz, ...OTHER });
    if (!top?.changed.length) continue;   // (gates-fpga: none)
    test(`#8122 example ${name}: its test bench passes with its top's ${top.changed.join(', ')} another board's (${hz / 1e6} MHz)`, { timeout: 180000 }, async () => {
      const r = await runTestbench(name, { edit: { [f.path]: top.text } });
      assert.ok(r.passed, r.log.filter((l) => /ERROR/.test(l)).slice(0, 5).join('\n') || r.log.slice(-5).join('\n'));
      assert.deepEqual(r.warnings, []);
    });
  }
}

test('#8122 the examples whose tops take a clock or a level: every one but gates-fpga', () => {
  const taking = EXAMPLES.filter((name) => { const ex = example(name), f = topFileOf(ex.sources, ex.project.top); return setGenericDefaults(f.text, f.lang, OTHER).changed.length; });
  assert.deepEqual(taking, EXAMPLES.filter((n) => n !== 'gates-fpga'));
});
