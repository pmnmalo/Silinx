// The pins a design uses on the GW5A-25A (#11466): each has the fuses of its own settings alone. Apicula 0.32's gowin_pack, and Silinx's
// port of it, gave it an unused pin's too: 8 mA, no open drain, and the pull of the pin's configuration function (down on E1, none on B2
// and C2). Built from Verilog by the flow on the Tang Primer 25K; the fuses read back from the .fs by test/gowin-fs-lib.mjs and compared
// with those Apicula 0.32's database gives the settings asked for. A drive the chip has not is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from './gowin-pack-lib.mjs';
import { gw5aDatabase, usedPins, pinFuses, unusedPinFuses } from './gowin-fs-lib.mjs';

const PART = { device: 'gw5a-25a', pkg: 'mg121', speed: '-1' };
const IN = { PADDI: 'PADDI', HYSTERESIS: 'NONE', DRIVE: '0', OPENDRAIN: 'OFF' };
const OUT = { ODMUX_1: '1', TO: 'INV', IOB_UNKNOWN51: 'TRIMUX', HYSTERESIS: 'NONE', OPENDRAIN: 'OFF', DRIVE: '8' };
// port: its ball, its settings in the CST, the same as attributes of the database
const PORTS = {
  a: ['E1', 'PULL_MODE=UP', { ...IN, PULLMODE: 'UP' }], b: ['C2', 'PULL_MODE=UP', { ...IN, PULLMODE: 'UP' }], c: ['B2', 'PULL_MODE=DOWN', { ...IN, PULLMODE: 'DOWN' }],
  d: ['K2', 'PULL_MODE=NONE', { ...IN, PULLMODE: 'NONE' }],
  w: ['K1', 'DRIVE=4', { ...OUT, DRIVE: '4' }], x: ['L1', 'DRIVE=16', { ...OUT, DRIVE: '16' }], y: ['L2', 'OPEN_DRAIN=ON', { ...OUT, OPENDRAIN: 'ON' }], z: ['K4', '', OUT],
};

test('#11466 inputs and outputs with pulls, drives and an open drain: every pin has its own settings\' fuses, none of an unused pin\'s', { timeout: 120000 }, async () => {
  const text = 'module pins(input a, b, c, d, output w, x, y, z);\n  assign {w, x, y, z} = {a, b, c, d};\nendmodule\n';
  const cst = Object.entries(PORTS).map(([p, [ball, set]]) => `IO_LOC "${p}" ${ball};\nIO_PORT "${p}" IO_TYPE=LVCMOS33 ${set};\n`).join('');
  const { r, log, files } = await build('pins', { text, cst }, PART);
  assert.ok(r.ok, `${r.error} ${log.filter(l => /error/i.test(l)).join(' ')}`);
  assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
  const db = await gw5aDatabase(), routed = files['open/routed.json'], balls = new Map([...db.pinout.get('GW5A-25A').get('MBGA121N')].map(([ball, pin]) => [ball, [pin].flat(9)[0]]));
  const lines = Buffer.from(files['pins.fs']).toString('latin1').split('\n').slice(db.cmd_hdr.length), width = Math.ceil(db.height / 8) * 8;
  const set = ([y, x]) => lines[x][width - 1 - y] === '1';
  assert.deepEqual(usedPins(routed, db).sort(), Object.values(PORTS).map(([ball]) => balls.get(ball)).sort());
  let removed = 0;
  for (const [port, [ball, , attrs]] of Object.entries(PORTS)) {
    const own = pinFuses(db, balls.get(ball), { IO_TYPE: 'LVCMOS33', BANK_VCCIO: '3.3', ...attrs }), has = f => own.some(o => o.join() === f.join());
    assert.ok(own.length > 3 && own.every(set), `${port}: its own fuses`);
    const others = unusedPinFuses(db, balls.get(ball)).filter(f => !has(f));
    assert.deepEqual(others.filter(set), [], `${port}: an unused pin's fuses`);
    removed += others.length;
  }
  assert.ok(removed >= 2 * Object.keys(PORTS).length, `${removed}`);
});

test('#11466 a drive the GW5A has not at the pin\'s standard: refused with those it has, never an output with no drive', { timeout: 120000 }, async () => {
  const drive = (std, d) => build('t', { text: 'module t(input a, output z); assign z = a; endmodule', cst: `IO_LOC "a" E2;\nIO_LOC "z" K1;\nIO_PORT "z" IO_TYPE=${std}${d ? ` DRIVE=${d}` : ''};\n` }, PART);
  for (const [std, d, has] of [['LVCMOS33', 24, '2, 4, 6, 8, 12, 16'], ['LVCMOS12', 12, '2, 4, 6, 8']]) {
    const { r } = await drive(std, d);
    assert.equal(r.ok, false);
    assert.match(r.error, new RegExp(`gowin_pack: \\S+: the GW5A-25A has no DRIVE=${d} at ${std}: ${has} \\(mA\\)$`));
  }
  for (const [std, d] of [['LVCMOS33', 16], ['LVCMOS33', 0], ['LVCMOS12', 8]]) {
    const { r, log } = await drive(std, d);
    assert.ok(r.ok, `${std} ${d}: ${r.error}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
  }
});
