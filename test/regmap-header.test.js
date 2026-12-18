// Where a register map's header is written (#8948, core/regmap-header.js): the editor's Header button's place and the MCP's
// related_view header's, from one function, read here on the examples as they are on disk: regs-avr's (a bench of an
// Arduino and an FPGA: the microcontroller's folder, uno/), regs-zynq's (an AXI4-Lite map in the Zybo's folder: its ps/), a
// project of one FPGA (firmware/), a single device's AXI4-Lite map (ps/); a map in error: no header, said why.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { regmapHeaderPath, regmapHeaderToWrite } from '../core/regmap-header.js';
import { devicesInFoldersOf } from '../core/devices-in-folders.js';
import { readRegmap } from '../core/regmap.js';
import { regmapHeader } from '../core/regmap-c.js';
import { setBuildChannel, buildChannel } from '../core/build-channel.js';
import { withBenchDevices } from '../core/bench-shape.js';

// (a bench of several devices: the development build's, as the server runs it, #7925)
const was = buildChannel();
before(() => setBuildChannel('dev'));
after(() => setBuildChannel(was));

const EX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');
// an example as the interface views it: its project with its bench's devices (as server/projects.js reads it), its files,
// its bench's texts (server/bench-texts.js's)
function example(name) {
  const dir = path.join(EX, name);
  const files = fs.readdirSync(dir, { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => fs.statSync(path.join(dir, f)).isFile());
  const texts = Object.fromEntries(files.filter(f => /\.circ\.json$/.test(f)).map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  const map = f => readRegmap(fs.readFileSync(path.join(dir, f), 'utf8')).regmap;
  const bench = files.find(f => /(^|\/)bench\.circ\.json$/.test(f));
  return { pj: withBenchDevices(JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), texts[bench]), viewed: { files, texts }, map };
}

test('#8948 a register map\'s header: its System\'s microcontroller\'s folder, a Zynq node\'s ps/, else firmware/ or ps/', async () => {
  const avr = example('regs-avr');
  assert.equal(devicesInFoldersOf(avr.pj, avr.viewed), true);
  assert.equal(regmapHeaderPath(avr.map('fpga/pwm_regs.regs.json'), 'fpga/pwm_regs.regs.json', avr.pj, avr.viewed), 'uno/pwm_regs.h');
  const zynq = example('regs-zynq'), cnt = zynq.map('zybo/cnt_regs.regs.json');
  assert.equal(cnt.bus, 'axi');
  assert.equal(regmapHeaderPath(cnt, 'zybo/cnt_regs.regs.json', zynq.pj, zynq.viewed), 'zybo/ps/cnt_regs.h');
  // (a project of one FPGA: no folder of a microcontroller, no node's: firmware/, ps/)
  const one = { name: 'one', top: 'pwm_regs', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, board: 'basys2', files: [] };
  const viewed = { files: ['silinx.json', 'basys2/src/pwm_regs.regs.json'], texts: {} };
  assert.equal(devicesInFoldersOf(one, viewed), false);
  assert.equal(regmapHeaderPath({ ...cnt, bus: 'spi', name: 'pwm_regs' }, 'basys2/src/pwm_regs.regs.json', one, viewed), 'firmware/pwm_regs.h');
  assert.equal(regmapHeaderPath(cnt, 'basys2/src/cnt_regs.regs.json', one, viewed), 'ps/cnt_regs.h');
  // (the release build: no bench of several devices, no device's folder: firmware/, ps/)
  setBuildChannel('release');
  try {
    assert.equal(devicesInFoldersOf(avr.pj, avr.viewed), false);
    assert.equal(regmapHeaderPath(avr.map('fpga/pwm_regs.regs.json'), 'fpga/pwm_regs.regs.json', avr.pj, avr.viewed), 'firmware/pwm_regs.h');
    assert.equal(regmapHeaderPath(cnt, 'zybo/cnt_regs.regs.json', zynq.pj, zynq.viewed), 'ps/cnt_regs.h');
  } finally { setBuildChannel('dev'); }
  // what is written and said
  assert.deepEqual(await regmapHeaderToWrite(cnt, 'zybo/cnt_regs.regs.json', zynq.pj, zynq.viewed),
    { file: 'zybo/ps/cnt_regs.h', code: regmapHeader(cnt).code, message: 'Wrote zybo/ps/cnt_regs.h, the header of cnt_regs.regs.json.' });
});

test('#8948 a register map in error: no header, its errors said', async () => {
  const avr = example('regs-avr'), m = avr.map('fpga/pwm_regs.regs.json');
  const clash = { ...m, registers: [...m.registers, { ...m.registers[0], name: 'other' }] };
  const r = await regmapHeaderToWrite(clash, 'fpga/pwm_regs.regs.json', avr.pj, avr.viewed);
  assert.deepEqual(Object.keys(r), ['error']);
  assert.match(r.error, /^pwm_regs\.regs\.json: .*other.*: no header written$/);
});
