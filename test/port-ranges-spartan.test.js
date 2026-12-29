// #11628 on the Spartan-3E (the Basys2) and the Spartan-6 (the Nexys3), through the whole open flow: a port of any declared range has the pins that
// the UCF gives its bits, the bitstream that of (1 downto 0), no warning; the pads named by those indexes. (test/port-ranges-lib.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmp, openFlow } from './open-flow-lib.mjs';
import { findDeviceGraph, loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6, nextpnrS6Node } from '../packages/silinx-fpga/src/node.js';
import { DOWN, IO_RANGES, ONE_BIT, RANGES, SCALARS, SWAPPED, ioPins, pinsOf, rangesTest } from './port-ranges-lib.mjs';

const ucf = (p, x) => `NET "${p.replace(/\[(\d+)\]/, '<$1>')}" LOC = "${x}" | IOSTANDARD = LVCMOS33;\n`;
const device = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, pins = ['P11', 'L3', 'M5', 'M11', 'P7', 'P6'];

test('XC3S250E: a port of any declared range has its own pins, its pads named by its indexes, no warning', { timeout: 600000 }, () => {
  const build = (d, k, places = pinsOf(d, pins)) => {
    const dir = path.join(tmp, `ranges-${device.part}-${k}`), src = d.lang === 'vhdl' ? 'top.vhd' : 'top.v';
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, src), d.text);
    fs.writeFileSync(path.join(dir, 'top.ucf'), places.map(([p, x]) => ucf(p, x)).join(''));
    fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: 'ranges', version: 1, device, top: 'top', constraints: 'top.ucf', files: [{ path: src, lang: d.lang, role: 'design' }, { path: 'top.ucf', role: 'constraints' }] }));
    const r = openFlow(dir, path.join(dir, 'out'));
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.deepEqual(r.warnings, []);
    const xdl = path.join(dir, 'out', 'routed.xdl');
    // (the .bit's header has the design's name and the time)
    return { bit: fs.readFileSync(path.join(dir, 'out', 'top.bit')).subarray(100).toString('base64'), pads: fs.existsSync(xdl) ? [...fs.readFileSync(xdl, 'utf8').matchAll(/^inst "((?:a|y|io)<[^"]*)" "\w+",placed \S+ (\S+) /gm)].map(m => `${m[1]} ${m[2]}`).sort() : null };
  };
  const named = places => places.map(([p, x]) => `${p.replace(/\[(\d+)\]/, '<$1>')} ${x}`).sort();
  const down = build(DOWN, 'down');
  assert.ok(build(SWAPPED, 'swapped').bit !== down.bit, 'the two bits swapped: another bitstream');
  assert.deepEqual(down.pads, named(pinsOf(DOWN, pins).slice(2)));
  for (const [k, [range, d]] of Object.entries(RANGES).entries()) {
    const x = build(d, k);
    assert.ok(x.bit === down.bit, `y${range}: its bits are not on their own pins`);
    assert.deepEqual(x.pads, named(pinsOf(d, pins).slice(2)), range);
  }
  // (ports of one bit of another index: the scalars' bitstream)
  const at = d => d.pins.map((p, k) => [p, pins[k]]), scalars = build(SCALARS, 'scalars', at(SCALARS));
  for (const [k, [ports, d]] of Object.entries(ONE_BIT).entries()) assert.ok(build(d, `one${k}`, at(d)).bit === scalars.bit, ports);
  // (inputs and inouts too, with logic: their pads, the place of the logic following the order of a port's bits)
  for (const [k, [range, d]] of Object.entries(IO_RANGES).entries()) {
    const places = ioPins(d.bits, pins);
    assert.deepEqual(build({ ...d, text: d.text(true) }, `io${k}`, places).pads, named(places), range);
  }
});

const S6 = 'xc6slx16csg324-3';
rangesTest('XC6SLX16', { spec: { family: 'spartan6', part: S6, device: 'xc6slx16', pkg: 'csg324', speed: '-3', steps: ['synth', 'translate', 'map', 'par', 'bitgen'], startupClk: 'JtagClk', engine: 'nextpnr' },
  nextpnr: { spartan6: nextpnrS6Node() }, ext: 'ucf', pins: ['T10', 'T9', 'U16', 'V16', 'U15', 'V15'], line: ucf, header: 100, io: { device: () => loadDeviceCache(findDeviceGraph(S6)), bitDb: () => loadBitDbS6(S6) } });
