// The input-only pins of a package (#10335, core/input-only-pins.js) and Check Constraints of an output given one
// (core/constraints-diagnostics.js): an error at its line, an inout a warning, an input nothing, in a UCF and a QSF;
// the bit database's pads with no output the same pins; no board of Silinx's has an output on one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inputOnlyPins } from '../core/input-only-pins.js';
import { constraintsFileDiagnostics } from '../core/constraints-diagnostics.js';
import { BOARDS, resolveBoard } from '../core/devices.js';

const S3E = { family: 'spartan3e', part: 'xc3s1200e', package: 'fg320', speed: '-4' };
const EP4 = { family: 'cyclone4e', part: 'ep4ce22', package: 'f17', speed: 'c6' };
const bit = (name, dir) => ({ name, dir, width: 1, msb: null, lsb: null });
const check = async (file, text, device, ports) => constraintsFileDiagnostics(file, text, { ports, top: 't', device, inputOnly: await inputOnlyPins(device) }).map(d => `${d.severity}:${d.line}: ${d.message}`);

test('#10335 the input-only pins: the Spartan-3E\'s those the bit database has no output of, an Intel device\'s clock inputs, none elsewhere', async () => {
  for (const [part, pkg, n] of [['xc3s100e', 'cp132', 11], ['xc3s250e', 'cp132', 7], ['xc3s500e', 'fg320', 56], ['xc3s1200e', 'fg320', 56]]) {
    const pads = JSON.parse(fs.readFileSync(`packages/silinx-fpga/bitdb/${part}-${pkg}-pads.json`, 'utf8')).padFeatures;
    const noOutput = Object.keys(pads).filter(p => !Object.keys(pads[p]).some(f => /^(O|IO):/.test(f)));
    const pins = await inputOnlyPins({ part, package: pkg });
    assert.equal(pins.length, n, part);
    assert.deepEqual([...pins].sort(), noOutput.sort(), part);
  }
  assert.equal((await inputOnlyPins(EP4)).length, 15);
  for (const d of [{ part: 'xc6slx16', package: 'csg324' }, { part: 'ice40up5k', package: 'sg48' }, { part: 'xc3s999e', package: 'x1' }, {}, null]) assert.deepEqual(await inputOnlyPins(d), []);
});

test('#10335 Check Constraints, a UCF: an output on an input-only pin an error at its line, a bus\'s bit too, an inout a warning; the others none', async () => {
  const ports = [bit('a', 'in'), bit('y', 'out'), bit('z', 'inout'), { name: 'led', dir: 'out', width: 2, msb: 1, lsb: 0 }];
  assert.deepEqual(await check('t.ucf', '# y on R4\nNET "a" LOC = "P15" ;\nNET "Y" LOC = "r4" ;\nNET "z" LOC = "E17" ;\nNET "led<0>" LOC = "J14" ;\nNET "led<1>" LOC = "F4" ;\n', S3E, ports),
    ['error:3: Y is an output and R4 is an input-only pin', 'warning:4: z is an inout and E17 is an input-only pin: the design can only read it', 'error:6: led<1> is an output and F4 is an input-only pin']);
  // the Nexys2-500's LEDs, right on its own chip
  const nexys = 'NET "led<0>" LOC = "J14" ;\nNET "led<1>" LOC = "R4" ;\n';
  assert.deepEqual(await check('t.ucf', nexys, { ...S3E, part: 'xc3s500e' }, ports.slice(3)), []);
  assert.deepEqual(await check('t.ucf', nexys, S3E, ports.slice(3)), ['error:2: led<1> is an output and R4 is an input-only pin']);
  // no ports known (the top does not elaborate), a file it cannot read: nothing more said
  assert.deepEqual(await check('t.ucf', nexys, S3E, []), []);
});

test('#10335 Check Constraints, a QSF: an output on a Cyclone IV\'s dedicated clock input', async () => {
  const pin = (await inputOnlyPins(EP4))[0];
  const got = await check('t.qsf', `set_location_assignment ${pin} -to y\n`, EP4, [bit('y', 'out')]);
  assert.deepEqual(got, [`error:1: y is an output and ${pin} is an input-only pin`]);
  assert.deepEqual(await check('t.qsf', `set_location_assignment ${pin} -to y\n`, EP4, [bit('y', 'in')]), []);
});

test('#10335 no board has an output on an input-only pin of its device', async () => {
  let n = 0;
  for (const b of BOARDS) for (const v of [undefined, ...(b.variants ?? []).map(x => x.id)]) {
    const r = resolveBoard(b.id, { variant: v });
    const pins = r?.device ? await inputOnlyPins(r.device) : [];
    if (pins.length) n++;
    for (const x of r?.resources ?? []) if (x.dir === 'out') for (const p of x.pins) assert.ok(!pins.includes(String(p).toUpperCase()), `${b.id} ${v ?? ''}: ${x.name} on ${p}`);
  }
  assert.ok(n >= 6, String(n));
});
