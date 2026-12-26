// The UPduino v3 + VGA and the Tang Nano 20K + VGA (#10936): each its base board with a VGA connector on header pins nothing else of the
// board + VGA has, its bench part the base's but the pins under the connector. (The Papilio One's: papilio-one-vga.test.js.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { exampleUcf } from './examples-lib.mjs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { findBoard, resolveBoard } from '../core/devices.js';
import { readPins } from '../core/constraints-format.js';
import { VGA_CLOCKS } from '../core/example-clock.js';
import { checkCircuit } from '../core/circuit-check.js';

const VGA = {
  'upduino-vga': { vga_red: ['34', '43', '36'], vga_green: ['42', '38', '28'], vga_blue: ['12', '21'], vga_hsync: ['13'], vga_vsync: ['19'] },
  'tangnano20k-vga': { vga_red: ['73', '74', '75'], vga_green: ['85', '77', '27'], vga_blue: ['28', '25'], vga_hsync: ['42'], vga_vsync: ['41'] },
};
const pins = (id, name) => findBoard(id).resources.find((r) => r.name === name)?.pins, locs = (name, board) => readPins(resolveBoard(board).device, exampleUcf(name, { board }).text).assignments;

let tmp, P, ok;
before(async () => {
  tmp = await scratchEnv('silinx-vga-boards-');
  P = await import('../server/projects.js');
  ({ ok } = mcpTools((await import('../server/mcp.js')).handle));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

for (const [id, vga] of Object.entries(VGA)) {
  const base = id.replace('-vga', '');
  test(`#10936 the ${id}: the ${base}'s board, its VGA's ten pins no other part's, no display`, () => {
    const b = findBoard(id), all = b.resources.flatMap((r) => r.pins);
    for (const k of ['device', 'programmer', 'flash', 'source']) assert.deepEqual(b[k], findBoard(base)[k], k);
    assert.deepEqual(Object.fromEntries(Object.keys(vga).map((n) => [n, pins(id, n)])), vga);
    assert.equal(new Set(all).size, all.length, 'no pin of two parts');
    assert.deepEqual([b.spare, ...['seg', 'dp', 'an'].map((n) => pins(id, n))], [undefined, undefined, undefined, undefined]);
    for (const n of ['clk', 'rx', 'tx', 'sw', 'btn']) assert.deepEqual(pins(id, n), pins(base, n), n);
  });

  test(`#10936 vga-fpga on the ${id}: every port on a pin, New Project's bench whole and with nothing to say`, async () => {
    const a = locs('vga-fpga', id), at = Object.values(a).map((x) => x.loc);
    assert.deepEqual(exampleUcf('vga-fpga', { board: id }).unmatched, []);
    assert.deepEqual([at.length, new Set(at).size], [16, 16]);
    assert.deepEqual(Object.fromEntries(Object.entries(vga).map(([n, p]) => [n, p.map((_, i) => (a[p.length > 1 ? `${n}<${i}>` : n] ?? a[`${n}[${i}]`]).loc)])), vga);
    const project = `V${base}`, r = await ok('new_project_from_example', { example: 'vga-fpga', name: project, board: id });
    assert.doesNotMatch(r.text, /WARNING|shows nothing|no picture/);
    const files = await P.fileTree(project), clock = files.find((f) => f.endsWith('/vga_clock.vhd'));
    assert.equal(clock ? await P.readFile(project, clock) : undefined, VGA_CLOCKS[id]?.text);
    const m = JSON.parse(await P.readFile(project, files.find((f) => f.endsWith('bench.circ.json'))));
    assert.ok(m.parts.some((p) => p.type === `fpga-${id}`));
    assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info'), []);
  });
}

test('#10936 the Tang Nano 20K + VGA\'s eight LEDs: the board\'s own six, then LD6 and LD7 on J5 where the Tang Nano 20K has them, none on the connector\'s pins', () => {
  const led = (board) => { const a = locs('blinky-fpga', board); return Array.from({ length: 8 }, (_, i) => (a[`led<${i}>`] ?? a[`led[${i}]`]).loc); };
  assert.deepEqual(led('tangnano20k-vga'), ['15', '16', '17', '18', '19', '20', '51', '48']);
  assert.deepEqual(led('tangnano20k-vga'), led('tangnano20k'));
});
