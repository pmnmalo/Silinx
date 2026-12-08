// @silinx/xc16 on the reactive model's C (#5938, #5552: core/reactive-c-pic24.js): each drawing of the examples and of
// the edge cases (test/xc16-reactive-programs.mjs), its unit with the node's main.c, built by the package with no warning
// (its #pragma config too: the JTAG port off, the program's own) at every level and run on silinx-pic24: every tick of
// Timer1 its outputs the model's, as test/reactive-pic24.test.js checks XC16's builds. XC16's oracle: those programs
// (build/oracle-reactive/) built by XC16 v2.10, the same .hex as the package's (build/oracle-reactive.json, checked by
// test/silinx-xc16-package.test.js). The builds on the built package only (dist/: skipped, said why, elsewhere).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { TICK_MS } from '../core/reactive-c.js';
import { PIC24_FCY } from '../core/reactive-c-pic24.js';
import { randomVectors, runModel } from './reactive-lib.mjs';
import { reactivePrograms } from './xc16-reactive-programs.mjs';

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '../packages/silinx-xc16');
const DIST = path.join(PKG, 'dist');
const BUILT = fs.existsSync(path.join(DIST, 'manifest.json')) ? false : 'its dist/ is not built here (packages/silinx-xc16/build/build.sh, the workflow\'s)';
const NOTICE = 'Options have been disabled due to restricted license\nVisit https://www.microchip.com/compilers to purchase a new key.\n';
const SIZE = /^Program: \d+ instruction words of 24FJ1024GB610's 352128 \(\d+%\), static data \d+ bytes of its 32768 of RAM \(\d+%\)\n$/;
const rowOf = (model, pins, level) => model.outputs.map((o) => [...pins[o.name]].reverse().map(level).join('')).join('_');

test('#5938 the drawings\' C with the node\'s main.c, built by the package with no warning at every level: each tick of Timer1 its outputs the model\'s', { skip: BUILT, timeout: 600000 }, async () => {
  const { createXc16 } = await import('../packages/silinx-xc16/src/index.js');
  const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(DIST, p)) });
  const tick = TICK_MS * 1e9;   // (ps)
  const programs = reactivePrograms();
  assert.deepEqual(programs.map((p) => p.model.name), ['traffic', 'timer', 'alarm', 'lamps', 'edge_m', 'edge_a', 'edge_p', 'edge_t', 'blink']);
  for (const [k, { model: m, unit, files }] of programs.entries()) {
    for (const O of ['-O0', '-O1', '-O2', '-Os', '-O3']) {
      const r = await xc16.build({ files, optimize: O });
      assert.ok(r.ok, `${m.name} ${O}: ${r.log}`);
      // (only the free licence's notice at -Os and -O3, cc1's for each of the two files, then the size: no warning,
      // #pragma config read)
      const notice = ['-Os', '-O3'].includes(O) ? NOTICE.repeat(2) : '';
      assert.equal(r.log.slice(0, notice.length), notice, `${m.name} ${O}`);
      assert.match(r.log.slice(notice.length), SIZE, `${m.name} ${O}`);
      const node = new Pic24Node({ hex: r.hex });
      assert.equal(node.fcy, PIC24_FCY, 'its instruction clock the one main.c counts on');
      const vectors = randomVectors(m.inputs, 40, 61 + k), rows = [];
      for (let t = 0; t < vectors.length; t++) {
        for (const i of m.inputs) unit.pins[i.name].forEach((p, b) => node.setInput(p, Number((BigInt(vectors[t][i.name]) >> BigInt(b)) & 1n)));
        node.run((t + 1.5) * tick);
        rows.push(rowOf(m, unit.pins, (p) => node.device.ports.driven(p) ?? 0));
      }
      assert.deepEqual(rows, runModel(m, vectors), `${m.name} ${O}`);
      assert.deepEqual(node.messages().filter((x) => x.kind !== 'info'), [], `${m.name} ${O}: the emulator said nothing`);
    }
  }
});

test('#5938 the oracle\'s reactive programs (build/oracle-reactive/) are the drawings\' as the generator writes them', () => {
  // (XC16's builds of them, oracle-reactive.json, are of these sources: a change of the generator writes them again,
  // node test/xc16-reactive-programs.mjs, and XC16 builds them again, build/oracle.sh)
  const dir = path.join(PKG, 'build/oracle-reactive');
  for (const { model, files } of reactivePrograms()) {
    assert.deepEqual(fs.readdirSync(path.join(dir, model.name)).sort(), Object.keys(files).sort(), model.name);
    for (const [f, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(dir, model.name, f), 'utf8'), text, `${model.name}/${f}`);
  }
});

test('#5938 XC16\'s builds of the reactive programs (build/oracle-reactive.json): the package\'s the same .hex and messages at every level', { skip: BUILT, timeout: 600000 }, async () => {
  const { createHash } = await import('node:crypto');
  const { createXc16 } = await import('../packages/silinx-xc16/src/index.js');
  const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(DIST, p)) });
  const oracle = JSON.parse(fs.readFileSync(path.join(PKG, 'build/oracle-reactive.json'), 'utf8'));
  const dir = path.join(PKG, 'build/oracle-reactive');
  assert.deepEqual(Object.keys(oracle), fs.readdirSync(dir).sort());
  for (const p of Object.keys(oracle)) for (const O of ['-O0', '-O1', '-O2', '-Os', '-O3']) {
    const files = Object.fromEntries(fs.readdirSync(path.join(dir, p)).sort().map((f) => [f, fs.readFileSync(path.join(dir, p, f), 'utf8')]));
    const r = await xc16.build({ files, optimize: O });
    assert.equal(r.ok, true, r.log);
    const log = r.log.split('\n').filter((l) => l && !l.startsWith('Program: ')).join('\n');
    assert.equal(log, ['-Os', '-O3'].includes(O) ? NOTICE.repeat(2).trimEnd() : '', `${p} ${O}: no warning`);
    assert.deepEqual({ hex: createHash('sha256').update(r.hex).digest('hex'), log }, oracle[p][O], `${p} ${O}`);
  }
});
