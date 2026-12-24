// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a new project is made of (core/project-create.js, #9761), the module alone, with no place: an empty project of each
// start, an example's copy on its board, on another, with no board, a circuit's, an import's; what is refused; the example
// it is given left as it was. What each place writes of it: test/stores-table.test.js, test/new-project-board.test.js,
// test/project-create.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyProject, exampleProject, newProject, takenName, unknownTemplate } from '../core/project-create.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
function example(name) {
  const dir = path.join(ROOT, 'examples', name), files = {};
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const rel = path.relative(dir, path.join(e.parentPath, e.name)).replaceAll(path.sep, '/');
    if (e.isFile() && !e.name.startsWith('.') && rel !== 'silinx.json') files[rel] = fs.readFileSync(path.join(dir, rel), 'utf8');
  }
  return { json: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), files };
}
const names = (made) => Object.keys(made.files).sort();
const BENCH = 'bench.circ.json';

test('#9761 the module reads no disk and no page: core\'s modules alone', () => {
  const text = fs.readFileSync(path.join(ROOT, 'core/project-create.js'), 'utf8');
  const from = [...text.matchAll(/(?:from |import\()'([^']+)'/g)].map((m) => m[1]);
  assert.ok(from.length > 10);
  assert.deepEqual(from.filter((f) => !/^\.\/[\w-]+\.js$/.test(f)), ['../packages/silinx-fpga/src/parts.js']);
  assert.doesNotMatch(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''), /\b(process|Buffer|window|document|localStorage|fetch)\b/);
});

test('#9761 a name taken, in another case too, or a folder there that is no project', () => {
  assert.equal(takenName('Lab', ['Other']), null);
  assert.equal(takenName('lab', ['Lab']), 'project \'Lab\' already exists');
  assert.equal(takenName('lab', [{ name: 'Lab' }]), 'project \'Lab\' already exists');
  assert.equal(takenName('lab', [], true), 'project \'lab\' already exists');
  assert.equal(unknownTemplate('x'), 'unknown template \'x\'');
});

test('#9761 an empty project: its device\'s folder, its bench, no pins to write; a circuit\'s and a multi-device one\'s', async () => {
  const one = await emptyProject({ name: 'One', board: 'icebreaker' });
  assert.deepEqual([one.json.name, one.json.board, one.json.device.part, one.json.constraints], ['One', 'icebreaker', 'ice40up5k', 'icebreaker/constraints/top.pcf']);
  assert.deepEqual([names(one), one.dirs, one.pins], [[BENCH], ['icebreaker/src', 'icebreaker/sim', 'icebreaker/constraints'], false]);
  assert.equal(JSON.parse(one.files[BENCH]).parts[0].type, 'fpga-icebreaker');
  assert.equal((await emptyProject({ name: 'Chip' })).json.device.part, 'xc3s250e');
  const circuit = await emptyProject({ name: 'C', start: 'circuit' });
  assert.deepEqual([names(circuit), circuit.dirs, circuit.json.board], [[BENCH], ['src', 'sim'], null]);
  const multi = await emptyProject({ name: 'M', start: 'multi' });
  assert.deepEqual([names(multi).includes(BENCH), multi.dirs], [true, []]);
  // (an import's: its own files come after, no bench made; an untrusted project's marks)
  const theirs = await emptyProject({ name: 'T', marks: { trusted: false, madeBy: 'mcp' }, asGiven: true });
  assert.deepEqual([names(theirs), theirs.json.trusted, theirs.json.madeBy], [[], false, 'mcp']);
});

test('#9761 an example\'s copy: as it is, on another board, with no board, an import\'s; the example given left as it was', async () => {
  const blinky = example('blinky-fpga'), was = JSON.stringify(blinky), own = blinky.json.board;
  const same = await newProject({ name: 'Same', example: blinky });
  assert.deepEqual([same.json.name, same.json.board, same.pins], ['Same', own, false]);
  assert.ok(same.json.files.length && same.json.files.every((f) => f.path.startsWith(`${own}/`) && typeof same.files[f.path] === 'string'), names(same).join());
  assert.ok(same.json.constraints in same.files);
  // (another board: its own device, its constraints' format, the example's file left out: its pins to be written)
  const other = await exampleProject({ name: 'Other', example: blinky, board: 'icebreaker' });
  assert.deepEqual([other.json.device.part, other.json.constraints, other.pins], ['ice40up5k', 'icebreaker/constraints/top.pcf', true]);
  assert.deepEqual(names(other).filter((f) => /constraints/.test(f)), []);
  const top = (made) => made.files[made.json.files.find((f) => /\/top\.vhd$/.test(f.path)).path];
  assert.notEqual(top(other), top(same), 'its clock and its levels that board\'s');
  const none = await exampleProject({ name: 'None', example: blinky, board: null });
  assert.deepEqual([none.json.board, none.pins], [null, false]);
  assert.ok(JSON.parse(none.files[BENCH]).parts.length > 1, 'the chip and the circuit around it');
  // (an import's: its files where they are, no bench made)
  const theirs = await exampleProject({ name: 'Theirs', example: blinky, asGiven: true, marks: { trusted: false } });
  assert.deepEqual([names(theirs), theirs.json.trusted], [Object.keys(blinky.files).sort(), false]);
  assert.equal(JSON.stringify(blinky), was);
});

test('#9761 a Circuit example\'s copy: no board, no constraints, its bench its top module\'s; a file of bytes kept as it is', async () => {
  const traffic = example('traffic-circuit'), bytes = new Uint8Array([0, 255, 254]);
  traffic.files['doc/photo.png'] = bytes;
  const made = await newProject({ name: 'T', example: traffic, start: 'circuit' });
  assert.deepEqual([made.json.board ?? null, made.json.constraints ?? null, made.pins], [null, null, false]);
  assert.ok(names(made).includes(BENCH) && !names(made).some((f) => f.endsWith('.ucf')), names(made).join());
  assert.equal(made.files['doc/photo.png'], bytes);
  const blinky = example('blinky-fpga');
  blinky.files['doc/photo.png'] = bytes;
  const fpga = await newProject({ name: 'B', example: blinky, board: 'nexys2' });
  assert.equal(Object.entries(fpga.files).find(([f]) => f.endsWith('doc/photo.png'))[1], bytes);
});

test('#9761 a board or a device for an example of several devices: refused, nothing made', async () => {
  const system = example('uart-fpga-pico');
  for (const o of [{ board: 'basys2' }, { device: { part: 'xc3s250e' } }]) assert.deepEqual(await newProject({ name: 'S', example: system, ...o }), { error: 'S: its bench holds several devices, each its own board: give no board nor device' });
  assert.equal((await newProject({ name: 'S', example: system })).error, undefined);
});
