// What test/vivado/xc7z007s.test.js compares Vivado's bitstream of the XC7Z007S with (#4692, test/vivado/xc7z007s-lib.mjs),
// without Vivado: its design built by the Silinx toolchain, its Vivado script, and the comparison: a .bit with itself, the
// XC7Z010's, one of a pin moved, one of another length.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { resolveBoard } from '../core/devices.js';
import { run, warnings } from './xc7-examples-lib.mjs';
import { compareBits, dataLength, partIndex, partPins, partProject, PART, TARGET } from './vivado/xc7z007s-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-vivado-07s-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#4692 its project: Vivado\'s script builds it for the XC7Z007S, its .bit not compressed', async () => {
  const { dir, project } = partProject(path.join(tmp, 'script'));
  assert.doesNotMatch(fs.readFileSync(path.join(dir, project.constraints), 'utf8'), /COMPRESS/);
  const { generateVivadoBuild } = await import('../server/vivado.js');
  const gen = await generateVivadoBuild(project, dir, { board: resolveBoard(TARGET.board, { variant: TARGET.variant }).board });
  assert.deepEqual([gen.part, gen.warnings], [PART, []]);
  assert.doesNotMatch(fs.readFileSync(path.join(gen.buildDir, 'run.tcl'), 'utf8'), /COMPRESS/);
});

test('#4692 the comparison: Silinx\'s .bit with itself, nothing differs; the XC7Z010\'s, a pin moved, another length: each said', { timeout: 600000 }, async () => {
  const build = async (into, target) => {
    const p = partProject(path.join(tmp, into), target), { lines, result, error } = await run(p.dir, p.project);
    assert.equal(error, undefined, error?.message);
    assert.deepEqual(warnings(lines), []);
    return { ...p, result, bit: new Uint8Array(fs.readFileSync(path.join(p.dir, 'build', `${p.project.top}.bit`))) };
  };
  const s = await build('07s'), z10 = await build('10', { board: 'cora-z7', variant: '10' });
  const index = partIndex(), pins = partPins(s.dir, s.project, s.result);
  const same = compareBits(s.bit, s.bit, index, pins);
  assert.deepEqual(same.errors, []);
  assert.equal(same.lines[0], `5144 frames, ${16669920 / 8} bytes, ID code 0x03723093, ${pins.length} pins`);
  assert.match(same.lines[1], /^\d+ bits set by Vivado, 0 of them in no feature of the database$/);
  // the XC7Z010's of the same design: its name and its ID code alone (the same frames, the same pins)
  assert.deepEqual(compareBits(z10.bit, s.bit, index, pins).errors, ['the part named: Vivado\'s 7z010clg400, Silinx\'s 7z007sclg400',
    'the ID code: Vivado\'s 0x03722093, the part\'s 0x03723093', 'the ID code: Vivado\'s 0x03722093, Silinx\'s 0x03723093']);
  // a port on another pin than the .bit's
  const clk = pins.find((p) => p.port === 'clk'), moved = pins.map((p) => (p === clk ? { ...p, loc: 'K17' } : p));
  assert.deepEqual(compareBits(s.bit, s.bit, index, moved).errors.map((e) => e.replace(/\(.*\)/, '(…)')), ['pins: clk (…): an input with no input buffer in the .bit', `pins: ${index.raw.pins.H16.join('.')} (…): an IOB the .bit configures, no port's in the XDC`]);
  // the length its header gives
  const longer = Uint8Array.from(s.bit);
  let k = 13;
  while (longer[k] !== 0x65) k += 3 + ((longer[k + 1] << 8) | longer[k + 2]);
  longer[k + 4] ^= 4;
  assert.deepEqual(compareBits(longer, s.bit, index, pins).errors, [`the configuration data's bytes: Vivado's ${dataLength(longer)}, Silinx's ${dataLength(s.bit)}`]);
});
