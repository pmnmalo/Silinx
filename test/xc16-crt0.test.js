// @silinx/xc16's start-up code (crt0) as packages/silinx-xc16/build/gen-runtime.mjs writes it now, before a release of the
// package has it (#11034): generated, assembled and linked by the pinned package's tools (server/xc16-open.js, downloaded by
// its first use) in the place of the package's own, and run on silinx-pic24. The published package's: silinx-xc16-package.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import './xc16-example-build.mjs';   // (the tests' shared folder of the package, SILINX_XC16_DIR)
import { serverXc16 } from '../server/xc16-open.js';
import { openXc16Steps, runOpenXc16Steps } from '../core/xc16-open-build.js';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';

const ROOT = path.join(import.meta.dirname, '..'), OWN = '/sysroot/silinx/lib/silinx-crt0.o', DSWPAG = 0x0034 >> 1;

function crt0Source() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-crt0-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'packages/silinx-xc16/build/gen-runtime.mjs'), ROOT, out]);
    return fs.readFileSync(path.join(out, 'silinx-crt0.s'), 'utf8');
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
}

/** A C program linked with the crt0 of the sources: { hex, sym(name) (its address) }; no message of the tools. */
async function build(c) {
  const xc16 = await serverXc16(), lines = [];
  const as = await xc16.run('as', ['-p24FJ1024GB610', '-mdfp=/xc16', '-o', 'silinx-crt0.o', 'silinx-crt0.s'], { 'silinx-crt0.s': crt0Source() });
  assert.deepEqual([as.code, as.log.trim()], [0, ''], 'crt0 assembled, no warning');
  const steps = openXc16Steps({ id: 'p', mcpu: '24FJ1024GB610', units: ['src/main.c'] });
  const ld = steps.find((s) => s.tool === 'ld');
  assert.ok(ld.args.includes(OWN));
  ld.args = ld.args.map((a) => (a === OWN ? 'out/crt0.o' : a));
  const r = await runOpenXc16Steps(xc16, steps, { 'src/main.c': c, 'out/crt0.o': as.work['silinx-crt0.o'] }, { log: (l) => lines.push(l) });
  assert.deepEqual([r.code, lines], [0, []], 'built, no warning');
  const text = (x) => (typeof x === 'string' ? x : new TextDecoder().decode(x)), map = text(r.out['out/p.map']);
  return { hex: text(r.out['out/p.hex']), sym: (n) => parseInt(new RegExp(`0x([0-9a-f]+)\\s+_${n}\\b`).exec(map)[1], 16) };
}

test('#11034 regression: the C data above 0x7FFF is initialised and cleared through its own EDS page, whatever DSWPAG the reset leaves (0, the PIC24FJ1024GB610\'s); the data below as before', async () => {
  const eds = (at) => `__attribute__((eds, space(eds), address(${at})))`;
  const { hex, sym } = await build(`
    __eds__ volatile int set[3] ${eds('0x8200')} = { 7, 0x1234, -2 };
    __eds__ volatile int zero[100] ${eds('0x8300')};
    volatile int low[3] = { 5, 6, 0x4321 }, none[4];
    volatile int seen, ready;
    int main(void) { seen = set[1] + zero[99]; zero[3] = 0x55; ready = 1; while (1); }`);
  for (const page of [0, 1, 4]) {
    const { cpu } = new Pic24Node({ hex }), at = (a) => cpu.mem[a >> 1];
    cpu.mem[DSWPAG] = page;
    cpu.mem.fill(0xaaaa, 0x8200 >> 1, 0x83c8 >> 1);   // (the RAM's own value before the start-up)
    for (let i = 0; i < 20000 && at(sym('ready')) !== 1; i++) cpu.step();
    assert.deepEqual(cpu.log.filter((l) => l.kind !== 'info').map((l) => l.text), [], `DSWPAG ${page}: no trap, no warning`);
    assert.deepEqual([at(sym('ready')), at(sym('seen'))], [1, 0x1234], `DSWPAG ${page}: main reached`);
    assert.deepEqual([at(0x8200), at(0x8202), at(0x8204), at(0x8206)], [7, 0x1234, 0xfffe, 0xaaaa]);
    assert.deepEqual([at(0x8300), at(0x8306), at(0x83c6)], [0, 0x55, 0]);
    assert.deepEqual([0, 2, 4].map((i) => at(sym('low') + i)), [5, 6, 0x4321]);
    assert.deepEqual([0, 2, 4, 6].map((i) => at(sym('none') + i)), [0, 0, 0, 0]);
  }
});
