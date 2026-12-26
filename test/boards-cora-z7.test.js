// The Cora Z7-10 (the Z7-07S: test/boards-cora-z7-07s.test.js; #4692, core/boards-vivado.js): its pins against Digilent's Cora-Z7-10-Master.xdc and Project X-Ray's
// database, its processing system the Arty Z7's; every example on it, its LEDs, switches and display on the Pmods and the
// shield header; uart-zynq moved to it with the MCP server: checked, simulated, its PL built, no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { rewrite } from './mcp-rewrite-helper.js';
import * as dev from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';
import { buildCommands } from '../server/programmer.js';
import { psOfBoard, psStarter } from '../core/zynq-ps.js';
import { psFnProblems } from '../core/zynq-ps-map.js';
import { BOARD_IO } from '../core/board-io-table.js';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';

const B = BOARDS.find((b) => b.id === 'cora-z7');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-cora-z7-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const pinsOf = (name) => B.resources.find((r) => r.name === name).pins;

test('#4692 the Cora Z7-10: the XDC\'s pins, each once, an IOB of a 3.3 V bank of the XC7Z010; no plain LEDs, no switches', () => {
  assert.deepEqual([B.name, B.vendor, B.device], ['Digilent Cora Z7', 'Digilent', { family: 'zynq', part: 'xc7z010', package: 'clg400', speed: '-1' }]);
  assert.deepEqual(B.variants.map((v) => [v.id, v.label, v.device.part]), [['10', 'Cora Z7-10 (XC7Z010)', 'xc7z010'], ['07s', 'Cora Z7-07S (XC7Z007S)', 'xc7z007s']]);
  assert.deepEqual(dev.validateDevice(B.device), []);
  assert.deepEqual(Object.fromEntries(B.resources.map((r) => [r.name, r.pins.join(' ')])), {
    clk: 'H16', led0_rgb: 'N15 G17 L15', led1_rgb: 'M15 L14 G14', btn: 'D20 D19',
    ja: 'Y18 Y19 Y16 Y17 U18 U19 W18 W19', jb: 'W14 Y14 T11 T10 V16 W16 V12 W13',
    ck_io: 'U14 V13 T14 T15 V17 V18 R17 R14 N18 M18 U15 K18 J18 G15' });
  const all = B.resources.flatMap((r) => r.pins), db = loadBitDbXc7('xc7z010clg400-1');
  assert.equal(new Set(all).size, all.length);
  for (const p of all) assert.ok(db.pins[p] && ['34', '35'].includes(db.tileBank.get(db.pins[p][0])), p);
});

test('#4692 its processing system the Arty Z7\'s, its programmer Digilent\'s cable (openFPGALoader has no board of its name)', () => {
  // (its DDR but for the memory's part, by Digilent's board files)
  const arty = psOfBoard('arty-z7');
  assert.deepEqual(psOfBoard('cora-z7'), { ...arty, ddr: { ...arty.ddr, memory: 'MT41K256M16' } });
  const t = B.programmer.tools.openFPGALoader;
  assert.deepEqual([t.board, t.cable, t.webusb], [undefined, 'digilent', 'digilent']);
  assert.deepEqual(buildCommands('program', { tool: 'openFPGALoader', cable: t.cable, fpgaBoard: t.board, bitfile: 'top.bit' }), [{ cmd: 'openFPGALoader', args: ['-c', 'digilent', 'top.bit'] }]);
});

test('#4692 every example on it: every port on a pin of its own, the first LEDs the RGB LEDs\', the rest on the Pmods and the shield header', () => {
  const headers = new Set(['ja', 'jb', 'ck_io'].flatMap(pinsOf)), rgb = [...pinsOf('led0_rgb'), ...pinsOf('led1_rgb')];
  for (const name of EXAMPLES) {
    const { text, unmatched } = exampleUcf(name, { board: 'cora-z7' });
    assert.deepEqual(unmatched, [], name);
    const at = Object.fromEntries([...text.matchAll(/^set_property -dict \{ PACKAGE_PIN (\w+) .*\[get_ports \{(.+?)\}\]/gm)].map((m) => [m[2], m[1]]));
    assert.equal(new Set(Object.values(at)).size, Object.keys(at).length, name);
    for (const [port, pin] of Object.entries(at)) if (/^(sw|seg|an|dp)\b/.test(port)) assert.ok(headers.has(pin), `${name}: ${port} on ${pin}`);
    if (at['led[0]']) assert.ok(rgb.includes(at['led[0]']), `${name}: led[0] on ${at['led[0]']}`);
  }
});

test('#4692 its program\'s function in the PL (#9246): the board\'s processing system known by its description', () => {
  const n = { id: 'cora', kind: 'fpga', module: 'm', board: 'cora-z7', lang: 'vhdl', ps: 'cora/ps/main.c', psFn: 'cora/gcd.c' };
  assert.deepEqual(psFnProblems(n, ['cora/gcd.c']), []);
});

test('#4692 its Show inside: a point for each of its I/O', () => {
  // (the table's code: a resource's name, then four characters a point, core/board-io-pins.js)
  const n = Object.fromEntries(BOARD_IO['cora-z7'].split(' ').map((r) => { const [name, code] = r.split(':'); return [name, code.length / 4]; }));
  for (const r of B.resources.filter((x) => !/^j[ab]$/.test(x.name))) assert.equal(n[r.name], r.pins.length, r.name);
});

test('#4692 uart-zynq on the Cora Z7: checked, simulated (its hello on the terminal), its PL built, no warning', { timeout: 600000 }, async () => {
  await ok('new_project_from_example', { name: 'uz', example: 'uart-zynq' });
  await ok('change_device', { project: 'uz', device: 'zybo', board: 'cora-z7' });
  await rewrite(ok, { project: 'uz', path: 'zybo/ps/main.c', text: psStarter(psOfBoard('cora-z7'), 'Digilent Cora Z7') });
  const c = (await ok('check_drawing', { project: 'uz', file: 'bench.circ.json' })).text.split('\n');
  assert.equal(c[1], 'device zybo: FPGA, module leds on cora-z7-10, in VHDL; its PS\'s program zybo/ps/main.c: the Cortex-A9 at 650 MHz, UART0 on MIO 15 (TX) and 14 (RX), FCLK0 100 MHz');
  assert.equal(c.at(-1), 'Process "Check Bench" of bench.circ.json completed successfully.');
  const s = await ok('simulate', { project: 'uz', time_ns: 5e6 });
  assert.deepEqual([s.data.warnings, s.data.errors, s.data.terminals], [[], [], { term: 'Hello from the Cortex-A9 of Digilent Cora Z7\r\n' }]);
  const b = await ok('run_process', { project: 'uz', process: 'bitstream', node: 'zybo' });
  assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
});

test('#4692 its drawing names its Pmods\' pins as the board does: 1 by pin 1, GND in line with pins 5 and 11, VCC with 6 and 12', async () => {
  const { coraZ7Art } = await import('../web/js/emulator-cora-z7.js');
  const { BOARD_ART, CORA_Z7_PMODS, pmodPlace } = await import('../core/circuit-boards.js');
  const { partDefOf } = await import('../core/circuit-parts.js');
  const A = BOARD_ART['cora-z7'], svg = coraZ7Art(B);
  const texts = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]*)</g)].map(([, x, y, t]) => ({ x: +x, y: +y, t }));
  const pad = (at, n) => { const [dx, dy] = pmodPlace(at, Math.floor((n - 1) / 6), (n - 1) % 6); return [A.pin1[0] + dx * A.pitch, A.pin1[1] + dy * A.pitch]; };
  for (const [id, at] of Object.entries(CORA_Z7_PMODS)) {
    for (const [name, inner, outer] of [['GND', 5, 11], ['VCC', 6, 12]]) {
      const [x, y] = pad(at, inner);
      assert.equal(pad(at, outer)[1], y, `${id}${outer} beside ${id}${inner}`);
      const near = texts.filter((t) => t.t === name && t.x < x && x - t.x < A.pitch && Math.abs(t.y - 2 - y) < A.pitch / 2);
      assert.equal(near.length, 1, `${name} by ${id}${inner}`);
    }
    const [x, y] = pad(at, 1);
    assert.equal(texts.filter((t) => t.t === '1' && Math.hypot(t.x - x, t.y - y) < A.pitch).length, 1, `1 by ${id}1`);
  }
  // the bench's part has the same power pins there
  const power = partDefOf({ type: 'fpga-cora-z7' }).pins.filter((p) => p.supply);
  assert.deepEqual(power.map((p) => [p.conn.toLowerCase(), p.no, p.name, p.dx, p.dy]), Object.entries(CORA_Z7_PMODS).flatMap(([id, at]) =>
    [5, 6, 11, 12].map((n) => [id, n, n % 6 ? 'GND' : '3V3', ...pmodPlace(at, Math.floor((n - 1) / 6), (n - 1) % 6)])));
});
