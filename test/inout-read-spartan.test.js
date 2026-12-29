// #11647 on the Spartan-6 (the Nexys3) and the Spartan-3E (the Basys2): test/inout-read-lib.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmp, openFlow } from './open-flow-lib.mjs';
import { findDeviceGraph, loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6, nextpnrS6Node } from '../packages/silinx-fpga/src/node.js';
import { BUS, FILTER, HALF, readOnlyTest } from './inout-read-lib.mjs';

const ucf = (p, x) => `NET "${p.replace(/\[(\d+)\]/, '<$1>')}" LOC = "${x}" | IOSTANDARD = LVCMOS33;\n`;
const S6 = 'xc6slx16csg324-3';
readOnlyTest('XC6SLX16', { spec: { family: 'spartan6', part: S6, device: 'xc6slx16', pkg: 'csg324', speed: '-3', steps: ['synth', 'translate', 'map', 'par', 'bitgen'], startupClk: 'JtagClk', engine: 'nextpnr' },
  nextpnr: { spartan6: nextpnrS6Node() }, ext: 'ucf', pins: ['T10', 'T9', 'U16', 'V16', 'U15', 'V15'], line: ucf, header: 100, io: { device: () => loadDeviceCache(findDeviceGraph(S6)), bitDb: () => loadBitDbS6(S6) } });

test('XC3S250E: an inout port given Z is its pin\'s input, the bitstream that of an in port; a bit of a bus too; no warning', { timeout: 600000 }, () => {
  const device = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
  const build = (k, { lang, text }, places) => {
    const dir = path.join(tmp, `inout-read-${k}`), src = lang === 'vhdl' ? 'top.vhd' : 'top.v';
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, src), text);
    fs.writeFileSync(path.join(dir, 'top.ucf'), places.map(([p, x]) => ucf(p, x)).join(''));
    fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: 'read', version: 1, device, top: 'top', constraints: 'top.ucf', files: [{ path: src, lang, role: 'design' }, { path: 'top.ucf', role: 'constraints' }] }));
    const r = openFlow(dir, path.join(dir, 'out'));
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.deepEqual(r.warnings, []);
    return { bit: fs.readFileSync(path.join(dir, 'out', 'top.bit')).subarray(100).toString('base64'), files: fs.readdirSync(path.join(dir, 'out')) };
  };
  const one = [['clk', 'P11'], ['ps2c', 'L3'], ['y', 'M5']], two = [['clk', 'P11'], ['d[0]', 'L3'], ['d[1]', 'P6'], ['y', 'M5']];
  assert.ok(build('z', FILTER('inout', "  ps2c <= 'Z';\n"), one).bit === build('in', FILTER('in', ''), one).bit, 'ps2c: not the bitstream of an in port');
  assert.ok(build('bus-z', BUS('inout', "  assign p = 2'bzz;\n"), two).bit === build('bus-in', BUS('input', ''), two).bit, 'the bus of a module below: not the bitstream of an in port');
  assert.ok(build('half', HALF, two).bit.length > 1000);
});
