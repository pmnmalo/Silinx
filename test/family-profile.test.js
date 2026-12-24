// The device families' profiles (core/family-profile.js, #2310): each entry against the modules that make what it names
// (the clock managers of core/clocking.js, the block RAMs of core/blockram.js, the resources model's counts against
// Xilinx's data sheets, DS312 and DS160), and the browser's open flow asking the profile as it tested the families' names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { FAMILY_PROFILES, familyProfile } from '../core/family-profile.js';
import { planClock, clockPlanner } from '../core/clocking.js';
import { MEMORY_FAMILIES, planMemory } from '../core/blockram.js';
import { resourceCount, resourceOfPrimitive } from '../packages/silinx-fpga/src/resources.js';
import { FAMILY_INFO, ICE40_STEPS, ECP5_STEPS, ECP5_PARTS, GOWIN_STEPS, GATEMATE_STEPS, MISTRAL_STEPS, XC7_STEPS, MACHXO2_STEPS, MACHXO2_PARTS, MACHXO3_PARTS, CROSSLINKNX_PARTS, CERTUSNX_PARTS, NEXUS_STEPS } from '../packages/silinx-fpga/src/index.js';
import { findPart } from '../server/devices.js';

globalThis.SILINX_ASSETS = 'https://example.test/assets/';
const { browserOpenStatus, browserSteps, BROWSER_DEVICES } = await import('../web/js/open-flow-browser.js');

test('every profile is of a known family; a family with none gets an empty, frozen profile', () => {
  for (const f of Object.keys(FAMILY_PROFILES)) assert.ok(FAMILY_INFO[f], f);
  assert.deepEqual(Object.keys(FAMILY_PROFILES).sort(), ['artix7', 'certusnx', 'crosslinknx', 'cyclone5', 'ecp5', 'gatemate', 'gowin', 'ice40', 'machxo2', 'machxo3', 'spartan3e', 'spartan6']);
  for (const f of ['spartan3a', 'kintex7', 'nonsense', null, undefined]) {
    assert.deepEqual(familyProfile(f), {});
    assert.ok(Object.isFrozen(familyProfile(f)));
  }
  assert.equal(familyProfile('ice40').clock, undefined);
  assert.equal(familyProfile('ice40').blockRam, undefined);
  // (#2302: the ECP5 offers none of the Xilinx families' wizards; the iCE40 programs its flash, the ECP5 and the Gowin their
  // SRAM, #2298)
  for (const f of ['ecp5', 'machxo2', 'machxo3', 'crosslinknx', 'certusnx', 'gowin', 'gatemate', 'cyclone5']) for (const k of ['blockRam', 'multiplier', 'mapChoice']) assert.equal(familyProfile(f)[k], undefined, `${f} ${k}`);
  // (#7041: the Gowin's clock manager, the GW5A-25A's PLLA alone, clockManagerOf)
  for (const f of ['ecp5', 'machxo2', 'machxo3', 'crosslinknx', 'certusnx', 'gatemate']) assert.equal(familyProfile(f).clock, undefined, f);
  // (#9219: the Cyclone V's altera_pll, the three boards' parts)
  assert.equal(familyProfile('cyclone5').clock.parts.source, '^(5ceba4|5csema5|5cseba6)$');
  // (#2431: the GateMate's board not programmed from Silinx, openFPGALoader's)
  // (#5377: the Cyclone V's .rbf loaded into its SRAM, openFPGALoader over the board's USB-Blaster, #5379)
  assert.deepEqual(['ice40', 'ecp5', 'gowin', 'gatemate', 'cyclone5', 'machxo2', 'machxo3', 'crosslinknx', 'certusnx'].map(f => familyProfile(f).program), ['spi-flash', 'sram', 'sram', undefined, 'sram', 'sram', 'sram', 'sram', 'sram']);   // (#9212: the Nexus's too)
});

test('the clock manager: the primitive core/clocking.js plans for the family, its resource the resources model\'s', async () => {
  const clocked = Object.keys(FAMILY_PROFILES).filter(f => familyProfile(f).clock);
  assert.deepEqual(clocked, ['spartan3e', 'spartan6', 'gowin', 'cyclone5']);
  await clockPlanner({ family: 'gowin' });   // (the GW5A's planner, loaded on first use)
  await clockPlanner({ family: 'cyclone5' });   // (the Cyclone V's)
  for (const f of clocked) {
    const { manager, primitive, resource } = familyProfile(f).clock;
    assert.equal(planClock({ family: f, speed: f === 'spartan6' ? '-3' : '-4', inMHz: 50, input: 'clk', outputs: [] }).primitive, primitive, f);
    // (the Gowin's resources counted by UNISIM's names: its PLLA none of them, its PLLs the part's)
    if (f === 'gowin') { assert.deepEqual([manager, resource], ['plla', 'pll']); continue; }
    // (the Cyclone V's altera_pll: Intel's name, lower case, which resourceOfPrimitive's UNISIM-style names do not match, as
    // the Gowin's rPLL; its PLLs the part's)
    if (f === 'cyclone5') { assert.deepEqual([manager, resource], ['altera_pll', 'pll']); continue; }
    assert.equal(resourceOfPrimitive(f, primitive), resource, f);
    assert.equal(manager, resource);
  }
  assert.equal(resourceCount(findPart('gw5a-25a'), familyProfile('gowin').clock.resource), 6);
  assert.equal(resourceCount(findPart('5cseba6'), familyProfile('cyclone5').clock.resource), 6);
  // DS312 Table 1: DCMs; DS160 Table 1: CMTs, one PLL each
  assert.equal(resourceCount(findPart('xc3s100e'), familyProfile('spartan3e').clock.resource), 2);
  assert.equal(resourceCount(findPart('xc3s1200e'), familyProfile('spartan3e').clock.resource), 8);
  assert.equal(resourceCount(findPart('xc6slx16'), familyProfile('spartan6').clock.resource), 2);
  assert.equal(resourceCount(findPart('xc6slx45'), familyProfile('spartan6').clock.resource), 4);
});

test('the block RAMs: the families core/blockram.js makes, counted in the plan\'s unit', () => {
  assert.deepEqual(Object.keys(FAMILY_PROFILES).filter(f => familyProfile(f).blockRam), MEMORY_FAMILIES);
  // the plan's halves are the profile's unit: one RAMB16 is one on the Spartan-3E, two halves of 9 Kbit on the Spartan-6
  const big = f => planMemory({ family: f, kind: 'ram', ports: 'single', width: 36, depth: 512, writeMode: 'READ_FIRST', style: 'primitive' });
  assert.equal(familyProfile('spartan3e').blockRam.halves, false);
  assert.equal(big('spartan3e').halves, 1);
  assert.equal(familyProfile('spartan6').blockRam.halves, true);
  assert.equal(big('spartan6').halves, 2);
  // DS312: RAMB16s; DS160: 18 Kbit block RAMs, two halves each
  assert.equal(resourceCount(findPart('xc3s250e'), familyProfile('spartan3e').blockRam.resource), 12);
  assert.equal(resourceCount(findPart('xc6slx16'), familyProfile('spartan6').blockRam.resource), 64);
});

test('the multiplier: MULT18X18SIO on the Spartan-3E, DSP48A1 on the Spartan-6', () => {
  assert.equal(resourceOfPrimitive('spartan3e', 'MULT18X18SIO'), familyProfile('spartan3e').multiplier);
  assert.equal(resourceOfPrimitive('spartan6', 'DSP48A1'), familyProfile('spartan6').multiplier);
  assert.equal(resourceCount(findPart('xc3s500e'), familyProfile('spartan3e').multiplier), 20);
  assert.equal(resourceCount(findPart('xc6slx16'), familyProfile('spartan6').multiplier), 32);
  assert.equal(familyProfile('ice40').multiplier, undefined);
});

test('the Map\'s choice (#3138, #3447): the Spartan-6\'s alone, as the flow\'s spec.s6Map takes it', () => {
  assert.deepEqual(Object.keys(FAMILY_PROFILES).filter(f => familyProfile(f).mapChoice), ['spartan6']);
  for (const f of ['spartan3e', 'ice40', 'artix7', null]) assert.equal(familyProfile(f).mapChoice, undefined, String(f));
});

test('the open flow: the parts each family\'s Silinx toolchain takes, its bit database, the iCE40\'s own steps', async () => {
  for (const key of Object.keys(BROWSER_DEVICES)) {
    const dev = key.split('/')[0];
    const f = dev.startsWith('xc6') ? 'spartan6' : 'spartan3e';
    assert.ok(familyProfile(f).openFlow.parts.test(dev), key);
  }
  assert.equal(familyProfile('spartan3e').openFlow.bitDb, 'bitdb');
  assert.equal(familyProfile('spartan6').openFlow.bitDb, 's6');
  // nextpnr: the Spartan-3E's and the Spartan-6's engine (#2136, #2288, #2137), the 7-series' (#3146, in the browser #3143)
  assert.deepEqual(Object.keys(FAMILY_PROFILES).filter(f => familyProfile(f).openFlow?.nextpnr), ['spartan3e', 'spartan6', 'artix7']);
  const xc7 = familyProfile('artix7').openFlow;
  assert.deepEqual([xc7.bitDb, xc7.uarch, xc7.runner, xc7.layout, xc7.steps, xc7.package], ['xc7', 'xilinx', 'runNextpnrHimbaechelXilinx', 'nextpnrXc7', XC7_STEPS, undefined]);
  // (the Artix-7's parts with a bit database alone, #8943)
  for (const p of ['xc7a35t', 'xc7a100t']) assert.ok(xc7.parts.test(p), p);
  for (const p of ['xc7a15t', 'xc7a50t', 'xc7a75t', 'xc7a200t']) assert.ok(!xc7.parts.test(p), p);
  // (the Zynq-7000's XC7Z010 and XC7Z020 too, their programmable logic, #4680, and the XC7Z007S by the XC7Z010's, #4692; not its parts with no bit database)
  for (const p of ['xc7z010', 'xc7z020', 'xc7z007s']) assert.ok(xc7.parts.test(p), p);
  // (the Spartan-7's XC7S50, #6842; not its other parts)
  assert.ok(xc7.parts.test('xc7s50'));
  for (const p of ['xc7k70t', 'xc7z015', 'xc7z030', 'xc7s25', 'xc7s100', 'xc7a35', 'xc6slx16']) assert.ok(!xc7.parts.test(p), p);
  // (its runner is the package's, its WebAssembly files the micro-architecture's)
  const xc7Package = await import('@silinx/nextpnr-himbaechel-xc7');
  assert.equal(typeof xc7Package[xc7.runner], 'function');
  assert.equal(xc7Package.deviceOf('xc7a35tcpg236-1'), 'xc7a50t');
  assert.deepEqual(['xc7z010clg400-1', 'xc7z020clg400-1'].map(xc7Package.deviceOf), ['xc7z010', 'xc7z020']);
  // (#6842: the XC7S50's chip database, @silinx/nextpnr-himbaechel-xc7 0.6.0's, for its -1 and -2)
  assert.deepEqual(['xc7s50csga324-1', 'xc7s50csga324-2'].map(xc7Package.deviceOf), ['xc7s50', 'xc7s50']);
  assert.ok(xc7Package.devices.includes('xc7s50'));
  for (const dev of ['xc3s200a', 'xc3s400', 'xc6slx45t', 'xc7a35t']) {
    assert.ok(!familyProfile('spartan3e').openFlow.parts.test(dev) && !familyProfile('spartan6').openFlow.parts.test(dev), dev);
  }
  assert.equal(familyProfile('ice40').openFlow.tools, 'nextpnr-ice40');
  assert.equal(familyProfile('ice40').openFlow.steps, ICE40_STEPS);
  // (#2302) the families of YoWASP's tools: their package, its packer, the browser's key, their parts
  assert.deepEqual(Object.keys(FAMILY_PROFILES).filter(f => familyProfile(f).openFlow?.package), ['ice40', 'ecp5', 'machxo2', 'machxo3', 'crosslinknx', 'certusnx', 'gowin', 'gatemate', 'cyclone5']);
  // (#6184) the MachXO2 and MachXO3: one package, nextpnr-machxo2 and ecppack, their parts its chip databases'
  for (const [f, parts] of [['machxo2', MACHXO2_PARTS], ['machxo3', MACHXO3_PARTS]]) {
    const o = familyProfile(f).openFlow;
    assert.deepEqual([o.tools, o.packer, o.package, o.layout, o.mb, o.steps], ['nextpnr-machxo2', 'ecppack', '@yowasp/nextpnr-machxo2', 'nextpnrMachxo2', 38, MACHXO2_STEPS], f);
    for (const p of Object.keys(parts)) assert.ok(o.parts.test(p), p);
  }
  // (#9212) the CrossLink-NX and Certus-NX: one package, nextpnr-nexus and prjoxide, their parts its database's
  for (const [f, parts] of [['crosslinknx', CROSSLINKNX_PARTS], ['certusnx', CERTUSNX_PARTS]]) {
    const o = familyProfile(f).openFlow;
    assert.deepEqual([o.tools, o.packer, o.package, o.layout, o.mb, o.steps], ['nextpnr-nexus', 'prjoxide', '@yowasp/nextpnr-nexus', 'nextpnrNexus', 7, NEXUS_STEPS], f);
    for (const p of Object.keys(parts)) assert.ok(o.parts.test(p), p);
  }
  for (const p of ['lifcl-33', 'lfd2nx-17', 'lfcpnx-100', 'lifcl-40-9bg400c']) assert.ok(!familyProfile('crosslinknx').openFlow.parts.test(p) && !familyProfile('certusnx').openFlow.parts.test(p), p);
  for (const p of ['lcmxo2-7000he', 'lcmxo2-4000hc', 'lcmxo3d-9400hc', 'lcmxo3lf-6900c-5', 'lfe5u-25f']) assert.ok(!familyProfile('machxo2').openFlow.parts.test(p) && !familyProfile('machxo3').openFlow.parts.test(p), p);
  // (#2431) the GateMate: nextpnr and gmpack, Project Peppercorn's, in YoWASP's package
  const gm = familyProfile('gatemate').openFlow;
  assert.deepEqual([gm.tools, gm.packer, gm.package, gm.layout, gm.mb, gm.steps], ['nextpnr-himbaechel-gatemate', 'gmpack', '@yowasp/nextpnr-himbaechel-gatemate', 'nextpnrGatemate', 4, GATEMATE_STEPS]);
  // (#5377) the Cyclone V: Silinx's nextpnr-mistral, which writes the .rbf itself, its parts Mistral's e50f's and sx120f's
  const cv = familyProfile('cyclone5').openFlow;
  assert.deepEqual([cv.tools, cv.packer, cv.package, cv.layout, cv.steps], ['nextpnr-mistral', 'nextpnr-mistral', '@silinx/nextpnr-mistral', 'nextpnrMistral', MISTRAL_STEPS]);
  for (const p of ['5ceba4', '5csema5', '5cseba6']) assert.ok(cv.parts.test(p), p);
  for (const p of ['5cgxfc7', '5csema4', 'ep4ce22']) assert.ok(!cv.parts.test(p), p);
  assert.ok(gm.parts.test('ccgm1a1') && gm.parts.test('ccgm1a2') && !gm.parts.test('ccgm1a4'));
  // (#2303) the Gowin: nextpnr and gowin_pack (Silinx's port)
  const gowin = familyProfile('gowin').openFlow;
  assert.deepEqual([gowin.tools, gowin.packer, gowin.bitstream, gowin.package, gowin.layout, gowin.steps], ['nextpnr-himbaechel-gowin', 'gowin_pack', undefined, '@yowasp/nextpnr-himbaechel-gowin', 'nextpnrGowin', GOWIN_STEPS]);
  assert.ok(gowin.parts.test('gw1nr-9c') && !gowin.parts.test('gw1n-1'));
  const ecp5 = familyProfile('ecp5').openFlow;
  assert.deepEqual([ecp5.tools, ecp5.packer, ecp5.package, ecp5.layout, ecp5.steps], ['nextpnr-ecp5', 'ecppack', '@yowasp/nextpnr-ecp5', 'nextpnrEcp5', ECP5_STEPS]);
  for (const p of Object.keys(ECP5_PARTS)) assert.ok(ecp5.parts.test(p), p);
  for (const p of ['lfe5u-85', 'lfe5u-85f-6', 'ice40up5k', 'xc3s250e']) assert.ok(!ecp5.parts.test(p), p);
  assert.ok(familyProfile('ice40').openFlow.parts.test('ice40up5k') && !familyProfile('ice40').openFlow.parts.test('ice40zz9k'));
});

test('the browser\'s open flow asks the profile: the same answers per family as before', () => {
  const s3e = browserOpenStatus({ family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });
  assert.deepEqual([s3e.available, s3e.family, s3e.graph], [true, 'spartan3e', 'xc3s250ecp132-4.json.gz']);
  const s6 = browserOpenStatus({ family: 'spartan6', part: 'xc6slx16', package: 'csg324', speed: '-3' });
  assert.deepEqual([s6.family, s6.graph ?? null], ['spartan6', s6.available ? 'xc6slx16csg324-3.json.gz' : null]);
  const ice = browserOpenStatus({ family: 'ice40', part: 'ice40hx1k', package: 'tq144', speed: '' });
  assert.deepEqual([ice.available, ice.family, ice.part], [true, 'ice40', 'ice40hx1ktq144']);
  assert.match(browserOpenStatus({ family: 'ice40', part: 'ice40zz9k', package: 'tq144' }).reason, /not an iCE40 part of nextpnr-ice40/);
  // (#2302) the ECP5: its part with its speed, its tools served by the local server (the unbuilt layout's)
  const ecp5 = browserOpenStatus({ family: 'ecp5', part: 'lfe5u-85f', package: 'cabga381', speed: '-6' });
  assert.deepEqual([ecp5.available, ecp5.family, ecp5.part, ecp5.reason], [true, 'ecp5', 'lfe5u-85f-6cabga381', 'lfe5u-85f-6cabga381: nextpnr-ecp5 and ecppack (in the browser)']);
  assert.equal(browserOpenStatus({ family: 'ecp5', part: 'lfe5u-99f', package: 'cabga381', speed: '-6' }).reason, 'lfe5u-99f: not an ECP5 part of nextpnr-ecp5');
  assert.deepEqual(browserSteps(['bitgen'], { family: 'ecp5' }), ECP5_STEPS.map(s => s.id).filter(s => !['trce', 'postsynth', 'postpar'].includes(s)));   // (not the models, #2299)
  // (#2303) the Gowin: its place and route and gowin_pack in the browser
  const gw = browserOpenStatus({ family: 'gowin', part: 'gw1nr-9c', package: 'qn88', speed: '-6' });
  assert.deepEqual([gw.available, gw.part, gw.reason], [true, 'gw1nr-9c-6qn88', 'gw1nr-9c-6qn88: nextpnr-himbaechel-gowin and gowin_pack (in the browser)']);
  assert.deepEqual(browserSteps(['par'], { family: 'gowin' }), ['synth', 'translate', 'par']);
  // (#2431) the GateMate: nextpnr and gmpack in the browser
  const gm = browserOpenStatus({ family: 'gatemate', part: 'ccgm1a1', package: 'fbga324', speed: '' });
  assert.deepEqual([gm.available, gm.part, gm.reason], [true, 'ccgm1a1fbga324', 'ccgm1a1fbga324: nextpnr-himbaechel-gatemate and gmpack (in the browser)']);
  assert.equal(browserOpenStatus({ family: 'gatemate', part: 'ccgm1a4', package: 'fbga324', speed: '' }).reason, 'ccgm1a4: not a GateMate part of nextpnr-himbaechel-gatemate');
  assert.deepEqual(browserSteps(['bitgen'], { family: 'gatemate' }), ['synth', 'translate', 'par', 'bitgen']);
  // (#6184) the MachXO2 and MachXO3: their part with its speed, nextpnr-machxo2 and ecppack; no simulation models
  const xo2 = browserOpenStatus({ family: 'machxo2', part: 'lcmxo2-1200ze', package: 'mg132', speed: '-1' });
  assert.deepEqual([xo2.available, xo2.family, xo2.part, xo2.reason], [true, 'machxo2', 'lcmxo2-1200ze-1mg132', 'lcmxo2-1200ze-1mg132: nextpnr-machxo2 and ecppack (in the browser)']);
  const xo3 = browserOpenStatus({ family: 'machxo3', part: 'lcmxo3lf-6900c', package: 'bg256', speed: '-5' });
  assert.deepEqual([xo3.available, xo3.family, xo3.part], [true, 'machxo3', 'lcmxo3lf-6900c-5bg256']);
  assert.equal(browserOpenStatus({ family: 'machxo2', part: 'lcmxo2-7000he', package: 'tg144', speed: '-4' }).reason, 'lcmxo2-7000he: not a MachXO2 part of nextpnr-machxo2');
  assert.deepEqual(browserSteps(['bitgen'], { family: 'machxo3' }), ['synth', 'translate', 'par', 'bitgen']);
  // (#9212) the CrossLink-NX and Certus-NX: their part with its speed, nextpnr-nexus and prjoxide
  const nx = browserOpenStatus({ family: 'crosslinknx', part: 'lifcl-40', package: 'bg400', speed: '-9' });
  assert.deepEqual([nx.available, nx.family, nx.part, nx.reason], [true, 'crosslinknx', 'lifcl-40-9bg400', 'lifcl-40-9bg400: nextpnr-nexus and prjoxide (in the browser)']);
  const cnx = browserOpenStatus({ family: 'certusnx', part: 'lfd2nx-40', package: 'bg256', speed: '-8' });
  assert.deepEqual([cnx.available, cnx.family, cnx.part], [true, 'certusnx', 'lfd2nx-40-8bg256']);
  assert.equal(browserOpenStatus({ family: 'crosslinknx', part: 'lifcl-33', package: 'bg256', speed: '-8' }).reason, 'lifcl-33: not a CrossLink-NX part of nextpnr-nexus');
  assert.deepEqual(browserSteps(['bitgen'], { family: 'certusnx' }), ['synth', 'translate', 'par', 'bitgen']);
  // (#3143) the 7-series: its bit database, nextpnr's chip database; its back end's steps (nextpnr maps in its Place & Route)
  const xc7 = browserOpenStatus({ family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' });
  assert.deepEqual([xc7.available, xc7.family, xc7.part, xc7.graph, xc7.bitDb], [true, 'artix7', 'xc7a35tcpg236-1', null, 'xc7/xc7a35tcpg236-1.json.gz']);
  assert.deepEqual(browserSteps(['bitgen'], { family: 'artix7' }), ['synth', 'translate', 'par', 'bitgen']);
  assert.deepEqual(browserSteps(['synth', 'translate', 'map', 'par'], { family: 'artix7' }), ['synth', 'translate', 'par']);
  assert.deepEqual(browserSteps(['trce'], { family: 'artix7', synthUpToDate: true }), ['translate', 'par', 'trce']);
  assert.throws(() => browserSteps(['prombit'], { family: 'artix7' }), /no step prombit/);
  assert.deepEqual(browserSteps(['bitgen'], { family: 'gowin' }), ['synth', 'translate', 'par', 'bitgen']);
  // a family with no open flow, and a Spartan-6 part outside the Nexys3's, Atlys's, Mimas V2's and EDGE Spartan 6's kind: not the Silinx toolchain's
  for (const device of [{ family: 'spartan3a', part: 'xc3s200a', package: 'vq100', speed: '-4' }, { family: 'spartan6', part: 'xc6slx45t', package: 'fgg484', speed: '-3' }]) {
    const st = browserOpenStatus(device);
    assert.equal(st.available, false, device.part);
    assert.match(st.reason, /the Silinx toolchain supports the Spartan-3E and the Nexys3's, Atlys's, Mimas V2's and EDGE Spartan 6's Spartan-6 \(.*\), and the Artix-7, only/);
  }
  // the iCE40's steps (its own tools'), the others the Silinx toolchain's
  assert.deepEqual(browserSteps(['bitgen'], { family: 'ice40' }), ICE40_STEPS.map(s => s.id).filter(s => !['trce', 'postsynth', 'postpar'].includes(s)));   // (not the models, #2299)
  assert.deepEqual(browserSteps(['trce'], { family: 'ice40' }), ['synth', 'translate', 'par', 'trce']);   // (#2300: nextpnr's timing)
  assert.deepEqual(browserSteps(['par'], { family: 'ice40' }), ['synth', 'translate', 'par']);
  assert.deepEqual(browserSteps(['bitgen'], { family: 'ice40', synthUpToDate: true }), browserSteps(['bitgen'], { family: 'ice40' }).filter(s => s !== 'synth'));
  assert.throws(() => browserSteps(['impact'], { family: 'spartan3e' }), /not available in the Silinx toolchain/);
});

// (#7188) the program page's title: a Gowin board's by its part (the family's name, Gowin GW1N, is not the GW2A's nor the
// GW5A's); every other family's by its name (no programTitle)
test('#7188 programTitle: the Gowin parts by their names, the other families none', () => {
  const { programTitle } = familyProfile('gowin');
  assert.deepEqual(['gw1nr-9c', 'gw2ar-18c', 'gw2a-18c', 'gw5a-25a'].map(programTitle), ['Gowin GW1NR-9C', 'Gowin GW2AR-18C', 'Gowin GW2A-18C', 'Gowin GW5A-25A']);
  assert.deepEqual(Object.keys(FAMILY_PROFILES).filter((f) => FAMILY_PROFILES[f].programTitle), ['gowin']);
});
