// The clocks through the whole open flow on the Spartan-3E, split from test/open-flow-clocks.test.js (#7158: each file
// within a test file's 15 minutes): two DCMs, twelve global clocks, a pad's buffer into a DCM.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, tmp, openFlow, padNet, GENERAL, dcmClockPips } from './open-flow-lib.mjs';

// Two DCMs on the other devices (#47; checked against ISE: npm run check:open-flow gives DRC 0 errors /
// 0 warnings and a byte-identical .bit): feat_dcm2 with no constraints, on the XC3S100E CLK2X in CLK2X180's place
// (whose DCMs reach no global buffer from CLK2X180). The two DCMs on two sites, the first DCM's CLKIN on its dedicated
// path from the clock's pad (#92); the sites and the pad nextpnr's (#2756: Silinx's placer took the top-left and
// bottom-left DCMs and ISE's pad).
for (const [part, pkg] of [['xc3s100e', 'cp132'], ['xc3s500e', 'fg320'], ['xc3s1200e', 'fg320']]) {
  test(`the open flow: two DCMs (feat_dcm2) on the ${part.toUpperCase()}-${pkg.toUpperCase()}: complete bitstream, the exact warnings (#47)`, { timeout: 300000 }, () => {
    const dir = path.join(tmp, `dcm2-${part}`);
    fs.mkdirSync(dir, { recursive: true });
    let src = fs.readFileSync(path.join(ROOT, 'test/fixtures/open-flow/feat_dcm2/top.vhd'), 'utf8');
    if (part === 'xc3s100e') src = src.replace('CLK2X => open, CLK2X180 => b2x_u', 'CLK2X => b2x_u, CLK2X180 => open');
    fs.writeFileSync(path.join(dir, 'top.vhd'), src);
    fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: `dcm2-${part}`, version: 1, device: { family: 'spartan3e', part, package: pkg, speed: '-4' }, top: 'top',
      files: [{ path: 'top.vhd', lang: 'vhdl', role: 'design' }] }));
    const r = openFlow(dir, path.join(dir, 'out'));
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /top\.bit: complete \(every feature in the bit database\)/);
    const routed = fs.readFileSync(path.join(dir, 'out', 'routed.xdl'), 'utf8');
    const placedOf = type => Object.fromEntries([...routed.matchAll(new RegExp(`^inst "([^"]+)" "${type}",placed \\S+ (\\S+) `, 'gm'))].map(m => [m[1], m[2]]));
    assert.deepEqual(r.warnings, []);
    const dcms = placedOf('DCM');
    assert.deepEqual(Object.keys(dcms).sort(), ['u_dcma', 'u_dcmb']);
    assert.notEqual(dcms.u_dcma, dcms.u_dcmb);
    const clk = padNet(routed, 'clk');
    assert.match(clk, /^ {2}inpin "u_dcma" CLKIN ,\n/m);
    assert.match(clk, /^ {2}pip DCM_\w+ DCM_DLL_CLKPAD\d -> DCM_CLKIN ,$/m);
    assert.doesNotMatch(clk, GENERAL);
    // B's CLKIN and both feedbacks on the global lines (#93)
    const pips = dcmClockPips(routed);
    assert.equal(pips.length, 3, pips.join('; '));
    for (const p of pips) assert.match(p, / GCLK\d -> CLK(IN|FB)$/);
    assert.doesNotMatch(routed, /_TO_OMUX/);
  });
}

// Twelve global clocks on every device (#95; checked against ISE: npm run check:open-flow gives DRC 0
// errors / 0 warnings and a byte-identical .bit): feat_clocks12 with no constraints: the eight top /
// bottom buffers and five side buffers of the left (lines 0-4); in the left centre tile lines 0-4 come
// from the side buffers only (before: no free global clock buffer past the eighth).
for (const [part, pkg] of [['xc3s100e', 'cp132'], ['xc3s250e', 'cp132'], ['xc3s500e', 'fg320'], ['xc3s1200e', 'fg320']]) {
  test(`the open flow: twelve global clocks (feat_clocks12) on the ${part.toUpperCase()}-${pkg.toUpperCase()}: the side buffers, each line from one buffer per half, no warning (#95)`, { timeout: 300000 }, () => {
    const dir = path.join(tmp, `clocks12-${part}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'test/fixtures/open-flow/feat_clocks12/top.vhd'), path.join(dir, 'top.vhd'));
    fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: `clocks12-${part}`, version: 1, device: { family: 'spartan3e', part, package: pkg, speed: '-4' }, top: 'top',
      files: [{ path: 'top.vhd', lang: 'vhdl', role: 'design' }] }));
    const r = openFlow(dir, path.join(dir, 'out'));
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /top\.bit: complete \(every feature in the bit database\)/);
    assert.deepEqual(r.warnings, []);
    const routed = fs.readFileSync(path.join(dir, 'out', 'routed.xdl'), 'utf8');
    const bufs = [...routed.matchAll(/^inst "[^"]+" "BUFGMUX",placed \S+ (\S+) /gm)].map(m => m[1]).sort();
    assert.deepEqual(bufs, ['BUFGMUX_X0Y2', 'BUFGMUX_X0Y3', 'BUFGMUX_X0Y4', 'BUFGMUX_X0Y5', 'BUFGMUX_X0Y6', 'BUFGMUX_X1Y0', 'BUFGMUX_X1Y1', 'BUFGMUX_X1Y10', 'BUFGMUX_X1Y11', 'BUFGMUX_X2Y0', 'BUFGMUX_X2Y1', 'BUFGMUX_X2Y10', 'BUFGMUX_X2Y11']);
    // each quadrant line of each half driven from one buffer: the side one or the top / bottom one
    const drivers = new Map();
    for (const m of routed.matchAll(/pip (GCLKVM[LR])_\S+ GCLKVM[LR]_GCLK(CORE|LR)(\d) -> GCLKVMLR_GCLK_(UP|DN)\d /g)) {
      const k = `${m[1]} ${m[4]}${m[3]}`;
      drivers.set(k, new Set([...(drivers.get(k) || []), m[2]]));
    }
    for (const [k, d] of drivers) assert.equal(d.size, 1, k);
    for (const k of [0, 1, 2, 3, 4]) assert.ok(drivers.has(`GCLKVML DN${k}`) || drivers.has(`GCLKVML UP${k}`), `left line ${k}`);
    assert.ok(![...drivers].some(([k, d]) => /^GCLKVML .[NP][0-4]$/.test(k) && d.has('CORE')));
  });
}

// A clock pad driving a global buffer that feeds a DCM's CLKIN (#94; checked against ISE: npm run
// check:open-flow gives DRC 0 errors / 0 warnings and a byte-identical .bit): feat_dcm_bufgin with no
// constraints. The DCM's site and the buffer are chosen together: the clock on the GCLK pin whose
// buffer's line reaches the DCM's CLKIN (the pad, the buffer and the DCM nextpnr's, #2756: Silinx's placer took B7 ->
// BUFGMUX_X1Y10, D9 on the FG320), the pad into its buffer on the dedicated path, the DCM's outputs on the other
// buffers, no warning (before #94: the DCM's outputs took the buffers first, and the pad's buffer, not reaching the
// CLKIN, was said and reached through general routing).
for (const [part, pkg] of [['xc3s100e', 'cp132'], ['xc3s250e', 'cp132'], ['xc3s500e', 'fg320'], ['xc3s1200e', 'fg320']]) {
  test(`the open flow: a pad's global buffer into a DCM's CLKIN (feat_dcm_bufgin) on the ${part.toUpperCase()}-${pkg.toUpperCase()}: the DCM and the buffer together, no warning (#94)`, { timeout: 300000 }, () => {
    const dir = path.join(tmp, `dcm-bufgin-${part}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'test/fixtures/open-flow/feat_dcm_bufgin/top.vhd'), path.join(dir, 'top.vhd'));
    fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: `dcm-bufgin-${part}`, version: 1, device: { family: 'spartan3e', part, package: pkg, speed: '-4' }, top: 'top',
      files: [{ path: 'top.vhd', lang: 'vhdl', role: 'design' }] }));
    const r = openFlow(dir, path.join(dir, 'out'));
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /top\.bit: complete \(every feature in the bit database\)/);
    assert.deepEqual(r.warnings, []);
    const routed = fs.readFileSync(path.join(dir, 'out', 'routed.xdl'), 'utf8');
    const placedOf = type => Object.fromEntries([...routed.matchAll(new RegExp(`^inst "([^"]+)" "${type}",placed \\S+ (\\S+) `, 'gm'))].map(m => [m[1], m[2]]));
    assert.ok(placedOf('IBUF').clk && placedOf('BUFGMUX').u_bin && placedOf('DCM').u_dcm);
    const clk = padNet(routed, 'clk');
    assert.match(clk, /^ {2}inpin "u_bin" I0 ,$/m);
    assert.match(clk, /^ {2}pip CLK[TB]\w*_X\d+Y\d+ CLK[TB]_CKI\d -> CLK[TB]_GCLK\d ,$/m);
    assert.doesNotMatch(clk, GENERAL);
    // the CLKIN and the feedback on the global lines (#93)
    const pips = dcmClockPips(routed);
    assert.equal(pips.length, 2, pips.join('; '));
    for (const p of pips) assert.match(p, / GCLK\d -> CLK(IN|FB)$/);
    assert.doesNotMatch(routed, /_TO_OMUX/);
  });
}

// A DCM's clock on a pad that does not reach it on a dedicated path (#11219): the pad B8, which reaches another of the device's
// DCMs, and the DCM on its site by the UCF. Said once, by nextpnr or by Silinx (nextpnr 1.7.0 missed some), with the site's own pads.
for (const [part, pkg, site, pads] of [['xc3s250e', 'cp132', 'DCM_X1Y1', 'B9, A9, A10, C9'], ['xc3s500e', 'fg320', 'DCM_X1Y1', 'B10, A10, D10, E10'], ['xc3s1200e', 'fg320', 'DCM_X0Y1', 'K3, K4, K6, K5']]) {
  test(`the open flow: a DCM of the ${part.toUpperCase()}-${pkg.toUpperCase()} on ${site}, its CLKIN from B8 through general routing, said once (#11219)`, { timeout: 300000 }, () => {
    const dir = path.join(tmp, `dcm-far-${part}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'test/fixtures/open-flow/feat_dcm/top.vhd'), path.join(dir, 'top.vhd'));
    fs.writeFileSync(path.join(dir, 'top.ucf'), `NET "clk" LOC = "B8" | IOSTANDARD = LVCMOS33 ;\nNET "clk" CLOCK_DEDICATED_ROUTE = FALSE ;\nINST "u_dcm" LOC = "${site}" ;\n`);
    fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: `dcm-far-${part}`, version: 1, device: { family: 'spartan3e', part, package: pkg, speed: '-4' }, top: 'top',
      files: [{ path: 'top.vhd', lang: 'vhdl', role: 'design' }], constraints: 'top.ucf' }));
    const r = openFlow(dir, path.join(dir, 'out'));
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /top\.bit: complete \(every feature in the bit database\)/);
    assert.deepEqual(r.warnings, [`WARNING:nextpnr - DCM u_dcm: its CLKIN comes from the pad B8 through general routing: only ${pads} reach its CLKIN on a dedicated path.`]);
    const routed = fs.readFileSync(path.join(dir, 'out', 'routed.xdl'), 'utf8');
    assert.match(routed, new RegExp(`^inst "u_dcm" "DCM",placed \\S+ ${site} `, 'm'));
    assert.match(padNet(routed, 'clk'), GENERAL);
  });
}

// Two DCMs of the XC3S100E, their clocks from the pads B8, with no dedicated path to either, and A10 (#11224): A10's DCM on the
// site its dedicated path reaches, the other on the site left, said. nextpnr 1.7.0 took B8 as on a dedicated path to A10's site
// and put the DCMs the other way round, both clocks through general routing.
test('the open flow: two DCMs of the XC3S100E-CP132 with their clocks from B8 and A10, A10\'s on its dedicated path (#11224)', { timeout: 300000 }, () => {
  const dir = path.join(tmp, 'dcm-pads-xc3s100e');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'test/fixtures/open-flow/feat_dcm_pads/top.vhd'), path.join(dir, 'top.vhd'));
  fs.writeFileSync(path.join(dir, 'top.ucf'), 'NET "clk" LOC = "B8" | IOSTANDARD = LVCMOS33 ;\nNET "sclk" LOC = "A10" | IOSTANDARD = LVCMOS33 ;\n');
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name: 'dcm-pads-xc3s100e', version: 1, device: { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' }, top: 'top',
    files: [{ path: 'top.vhd', lang: 'vhdl', role: 'design' }], constraints: 'top.ucf' }));
  const r = openFlow(dir, path.join(dir, 'out'));
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /top\.bit: complete \(every feature in the bit database\)/);
  assert.deepEqual(r.warnings, ['WARNING:nextpnr - DCM u_dcma: its CLKIN comes from the pad B8 through general routing: only M6, N6, P6, P7 reach its CLKIN on a dedicated path.']);
  const routed = fs.readFileSync(path.join(dir, 'out', 'routed.xdl'), 'utf8');
  assert.match(routed, /^inst "u_dcma" "DCM",placed \S+ DCM_X0Y0 /m);
  assert.match(routed, /^inst "u_dcmb" "DCM",placed \S+ DCM_X0Y1 /m);
  assert.match(padNet(routed, 'clk'), GENERAL);
  assert.doesNotMatch(padNet(routed, 'sclk'), GENERAL);
});
