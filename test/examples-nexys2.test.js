// The examples built by the Silinx toolchain on the Nexys2-500's (the -1200's: test/examples-nexys2-1200.test.js, #10331; #6991: test/examples.test.js the Basys2's and the
// examples' own checks, each file within a test file's 15 minutes): test/examples-boards-lib.mjs. The Spartan-3E Starter Kit's
// (#8958, the Nexys2-500's XC3S500E-FG320): gates alone, the others' display a board without one (S3E_KIT_TARGETS).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, S3E_KIT_TARGETS, exampleUcf } from './examples-lib.mjs';
import { boardTests } from './examples-boards-lib.mjs';

boardTests(['nexys2', 's3e-starter'], { variant: '500' });

// (#8958) why the kit builds gates alone: every other example's ports with no pin on it, the display's (its LCD instead) and
// vga's colours past their first bit (its VGA one bit a colour); isqrt's, micro80's and selftest's upper switches too (4 on it)
test('#8958 the examples\' ports on the Spartan-3E Starter Kit: gates\' every one on a pin, the others\' display and vga\'s colours with none', () => {
  const DISPLAY = ['seg', 'dp', 'an'];
  const UNMATCHED = { 'gates-fpga': [], 'vga-fpga': ['vga_red[1..]', 'vga_green[1..]', 'vga_blue[1..]'] };
  for (const n of ['isqrt-fpga', 'micro80-fpga', 'selftest-fpga']) UNMATCHED[n] = ['sw[4..]', ...DISPLAY];
  assert.deepEqual(S3E_KIT_TARGETS, [{ board: 's3e-starter', examples: ['gates-fpga'] }]);
  for (const name of EXAMPLES) {
    assert.deepEqual(exampleUcf(name, { board: 's3e-starter' }).unmatched.sort(), (UNMATCHED[name] ?? DISPLAY).slice().sort(), name);
  }
});
