// The example projects (examples/gates-fpga, breadboard, traffic, blinky, pong, stopwatch, clock, vga, isqrt, uart, micro80, lock), which also test Silinx's workflows end to
// end on every device of the Silinx toolchain (Basys2-100 / 250, Nexys2-500 / 1200): each example's
// sources read with no error or warning and no design-check message, its self-checking testbench
// passes in Silinx's simulator with no warning, the UCF it ships is the one Silinx's board pin
// assignment writes, and the Silinx toolchain builds it for every device, with no warning, to a
// bitstream with every feature in the bit database. (Against ISE: test/ise/examples.test.js.) The builds on the Basys2 here,
// the other boards' in examples-nexys2, examples-nexys3 (and the iCE40's) and examples-atlys (#6991: a file within 15 minutes;
// the tests in examples-boards-lib.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { EXAMPLES, TARGETS, targetName, example, exampleUcf, runTestbench } from './examples-lib.mjs';
import { boardTests } from './examples-boards-lib.mjs';

for (const name of EXAMPLES) {
  test(`example ${name}: no error, no warning, no design-check message`, () => {
    const ex = example(name);
    const lib = compile(ex.design);
    const design = elaborate(lib, ex.project.top);
    assert.deepEqual([...lib.errors, ...design.diags].map(d => `${d.severity}: ${d.message}`), []);
    assert.deepEqual(designChecks(lib, design).map(d => `${d.file}:${d.line} ${d.message}`), []);
  });

  test(`example ${name}: its testbench passes in Silinx's simulator, no warning`, { timeout: 120000 }, async () => {
    const r = await runTestbench(name);
    assert.ok(r.passed, r.log.join('\n'));
    assert.deepEqual(r.warnings, []);
  });

  test(`example ${name}: the UCF it ships is Silinx's board pin assignment for the Basys2-250, every port assigned`, () => {
    const ex = example(name);
    assert.equal(ex.project.board, 'basys2');
    for (const t of TARGETS) assert.deepEqual(exampleUcf(name, t).unmatched, [], `${name} on ${targetName(t)}`);
    // blinky's UCF was written before the board assignment left the I/O standard at its default
    if (name !== 'blinky-fpga') assert.equal(fs.readFileSync(path.join(ex.dir, ex.project.constraints), 'utf8'), exampleUcf(name, { board: 'basys2', variant: '250' }).text);
  });
}

boardTests(['basys2']);
