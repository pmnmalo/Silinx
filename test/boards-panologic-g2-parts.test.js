// The Pano Logic G2 + parts (#12161): the G2's main board with the parts of gates-fpga and vga-fpga added on its board-to-board
// connector, in place of the DVI daughter board: each on a pin its published table is sure of, said to be added; both examples
// with every port on a pin, compiled with no message, for both parts; the specification's and the guide's tables the board's pins.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findBoard, resolveBoard } from '../core/devices.js';
import { boardGenericValues } from '../core/board-generics.js';
import { compile, elaborate } from '../core/compile.js';
import { ucfPort } from '../core/board-constraints.js';
import { PACKAGE_IO_S6 } from '../core/package-io-s6.js';
import { explicitSensitivity } from '../core/xst-sensitivity.js';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';
import { G2_PARTS, G2_PARTS_DESIGNS, g2PartsDesign } from './panologic-g2-designs.mjs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

const ID = 'panologic-g2-parts', b = findBoard(ID), g2 = findBoard('panologic-g2');
// the connector's rows by pin (o: outside, i: inside), its signals that go to the FPGA alone, as the source's table has them
const CONNECTOR = { '3o': 'D17', '3i': 'A14', '4o': 'A15', '4i': 'A16', '5o': 'A17', '5i': 'A18', '7o': 'D14', '7i': 'B14', '8o': 'B16', '8i': 'B18', '9o': 'E16', '9i': 'D15',
  '11o': 'H12', '11i': 'E14', '12o': 'F13', '12i': 'F15', '13o': 'H13', '20i': 'F12', '21i': 'C16', '23i': 'F14', '25i': 'D13' };
const ADDED = { led: ['12o', '13o'], btn: ['11o', '8o', '8i', '9o'], sw: ['9i', '11i', '12i', '23i'], vga_red: ['3o', '3i', '4o'], vga_green: ['4i', '5o', '5i'], vga_blue: ['7o', '7i'],
  vga_hsync: ['20i'], vga_vsync: ['21i'] };
const pinsOf = (name) => b.resources.find((r) => r.name === name)?.pins;

let tmp, P, ok;
before(async () => {
  tmp = await scratchEnv('silinx-g2-parts-');
  P = await import('../server/projects.js');
  ({ ok } = mcpTools((await import('../server/mcp.js')).handle));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#12161 the added parts: each on its pin of the connector, said to be added; the daughter board\'s gone, the main board\'s kept', () => {
  assert.deepEqual(Object.fromEntries(Object.keys(ADDED).map((n) => [n, pinsOf(n)])), Object.fromEntries(Object.entries(ADDED).map(([n, at]) => [n, at.map((p) => CONNECTOR[p])])));
  assert.deepEqual(b.resources.filter((r) => /\(added, on the board-to-board connector\)$/.test(r.label)).map((r) => r.name).sort(), Object.keys(ADDED).sort());
  assert.match(b.deviceNotes, /^With parts you add, none of them on the real board: .* Not tried on a board\. /);
  const all = b.resources.flatMap((r) => r.pins);
  assert.equal(new Set(all).size, all.length, 'no pin of two parts');
  // (not the DVI's reset, a question in the table, nor its DDC lines, nor the red LED's pin, not in it; D13 left over)
  assert.deepEqual(['C15', 'C14', 'C17', 'E12', 'D13'].filter((p) => all.includes(p)), []);
  const gone = g2.resources.filter((r) => ['LEDs', 'Buttons', 'DVI'].includes(r.group) && !/i2c/.test(r.name)).map((r) => r.name);
  assert.deepEqual(g2.resources.filter((r) => !gone.includes(r.name)).map((r) => [r.name, r.pins]).filter(([n, pins]) => String(pinsOf(n)) !== String(pins)), []);
  for (const k of ['device', 'variants', 'programmer', 'flash', 'source', 'speedVerified']) assert.deepEqual(b[k], g2[k], k);
  assert.deepEqual(boardGenericValues(resolveBoard(ID)), { CLK_HZ: 25000000, BTN_LOW: true, SW_LOW: false, LED_LOW: false });
});

test('#12161 the specification\'s and the guide\'s tables: the board\'s pins', () => {
  const read = (f) => fs.readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8');
  const spec = [...read('SPECIFICATION.md').matchAll(/^\| [^|]+ \| (`(?:led|btn|sw|vga_)[^|]*) \| ([A-Z]\d+(?:, [A-Z]\d+)*) \| ([\do, i]+) \|$/gm)].map((m) => [m[2], m[3]]);
  const want = ['led', 'btn', 'sw', 'vga_red', 'vga_green', 'vga_blue', ['vga_hsync', 'vga_vsync']].map((n) => [n].flat()).map((n) => [n.flatMap(pinsOf).join(', '), n.flatMap((x) => ADDED[x]).join(', ')]);
  assert.deepEqual(spec, want);
  const guide = read('user/en/boards.md');
  for (const [pins] of want) assert.ok(guide.includes(`| ${pins} |`), pins);
});

test('#12161 gates-fpga and vga-fpga: every port on a pin, no message, for both parts; the other ten lack parts', () => {
  for (const part of G2_PARTS) for (const name of G2_PARTS_DESIGNS) {
    const d = g2PartsDesign(name, part), what = `${name} on the ${part}`, lists = explicitSensitivity(d.sources);
    assert.deepEqual([d.device.part, exampleUcf(name, { board: ID }).unmatched], [part, []], what);
    const lib = compile(d.sources.map((s) => ({ ...s, text: lists.get(s.path) ?? s.text }))), e = elaborate(lib, d.top);
    assert.deepEqual([...lib.errors, ...e.diags], [], what);
    const bits = e.top.ports.map(ucfPort).reduce((n, p) => n + p.width, 0), nets = [...d.ucf.matchAll(/^NET "[^"]+"\s+LOC = "(\w+)" \| IOSTANDARD = LVCMOS33\b/gm)].map((m) => m[1]);
    assert.deepEqual([nets.length, new Set(nets).size], [bits, bits], what);
    assert.ok(nets.every((p) => PACKAGE_IO_S6[`${part}-fgg484`].io.split(' ').includes(p)), what);
  }
  // (the pixels' clock the board's 25 MHz, no PLL; the buttons 0 when pressed)
  const vga = g2PartsDesign('vga-fpga', 'xc6slx100');
  assert.match(vga.sources.map((s) => s.text).join('\n'), /CLK_HZ\s*:\s*integer := 25_000_000;[\s\S]*BTN_LOW\s*:\s*boolean := true;/);
  assert.match(vga.ucf, /PERIOD "clk" 40 ns/);
  assert.deepEqual(EXAMPLES.filter((n) => !exampleUcf(n, { board: ID }).unmatched.length), G2_PARTS_DESIGNS);
});

for (const [name, top] of [['gates-fpga', 'tb_gates'], ['vga-fpga', 'tb_vga']]) test(`#12161 the MCP server: ${name} made for the board, checked and simulated, no warnings`, async () => {
  const project = `p_${name.split('-')[0]}`, r = await ok('new_project_from_example', { name: project, example: name, board: ID, variant: '100' });
  assert.doesNotMatch(r.text, /WARNING|ERROR/);
  assert.deepEqual((await P.readProject(project)).device, { family: 'spartan6', part: 'xc6slx100', package: 'fgg484', speed: '-2' });
  const c = await ok('check_syntax', { project });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  const s = await ok('simulate', { project });
  assert.doesNotMatch(s.text, /WARNING|ERROR/);
  assert.match(s.text, new RegExp(top));
});

test('#12161 the MCP server: list_devices has the board, its two variants', async () => {
  assert.match((await ok('list_devices')).text, /^ {2}panologic-g2-parts: Pano Logic G2 \+ parts \(150 .*100 .*\)/m);
});
