// The pins of a device's package by name (#10807, core/package-pin-names.js) in Check Constraints and pin_planning: every board's
// pins are in its package's table; a pin with the right form and no such pin an error, in every format; an XDC's
// checks as the other formats'; a whole bus given a pin no port.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notAPin, packagePinNames } from '../core/package-pin-names.js';
import { constraintsFileDiagnostics } from '../core/constraints-diagnostics.js';
import { planPins } from '../core/pin-planning.js';
import { BOARDS, findFamily, findPart, resolveBoard } from '../core/devices.js';
import { constraintsFormatOf } from '../packages/silinx-fpga/src/parts.js';

const port = (name, width = 1, dir = 'out') => ({ name, dir, width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });
const check = async (id, text, ports, top = 't') => {
  const r = resolveBoard(id), device = r.device;
  return constraintsFileDiagnostics(`a.${constraintsFormatOf(device)}`, text, { ports, top, device, board: { ...r.board, resources: r.resources, device },
    iostandards: findFamily(findPart(device.part)?.family || device.family)?.ioStandards, pinNames: await packagePinNames(device) }).map(d => `${d.severity}:${d.line}: ${d.message}`);
};

test('#10807 every board\'s pins are pins of its package\'s table; a package of no table: null, no error', async () => {
  let n = 0;
  for (const b of BOARDS) {
    for (const variant of [undefined, ...(b.variants ?? []).map(v => v.id)]) {
      const r = resolveBoard(b.id, { variant });
      try { constraintsFormatOf(r.device); } catch { continue; }
      const names = await packagePinNames(r.device);
      assert.ok(names, `${b.id}: ${r.device.part}-${r.device.package}`);
      assert.deepEqual(r.resources.flatMap(x => x.pins).filter(p => notAPin(names, p, r.device.package)), [], b.id);
      n++;
    }
  }
  assert.ok(n > 90, `${n} boards`);
  assert.equal(await packagePinNames({ part: 'xc3s250e', package: 'zz9' }), null);
  assert.equal(await packagePinNames(null), null);
  assert.equal(notAPin(null, 'ZZ9', 'cp132'), null);
});

test('#10807 a pin of the package\'s form that it has not: an error in each format', async () => {
  const a = [port('a')];
  assert.deepEqual(await check('basys2', 'NET "a" LOC = "ZZ9" ;\n', a), ['error:1: ZZ9 is not a user I/O pin of the cp132 package']);
  assert.deepEqual(await check('basys3', 'set_property -dict { PACKAGE_PIN ZZ99 IOSTANDARD LVCMOS33 } [get_ports a]\n', a), ['error:1: get_ports a: ZZ99 is not a user I/O pin of the cpg236 package']);
  assert.deepEqual(await check('ulx3s', 'LOCATE COMP "a" SITE "ZZ99";\n', a), ['error:1: LOCATE COMP a: ZZ99 is not a user I/O pin of the cabga381 package']);
  assert.deepEqual(await check('crosslink-nx-evn', 'ldc_set_location -site {ZZ99} [get_ports {a}]\n', a), [`error:1: ldc_set_location a: ZZ99 is not a user I/O pin of the ${resolveBoard('crosslink-nx-evn').device.package} package`]);
  assert.deepEqual(await check('de10-lite', 'set_location_assignment PIN_ZZ99 -to a\n', a), [`error:1: set_location_assignment a: PIN_ZZ99 is not a user I/O pin of the ${resolveBoard('de10-lite').device.package} package`]);
});

test('#10807 an XDC is checked as the other formats: the family\'s standards and drives, the bank\'s voltage, a pin given twice, the ports with none', async () => {
  const x = 'set_property PACKAGE_PIN U16 [get_ports a]\nset_property IOSTANDARD LVFOO [get_ports a]\nset_property DRIVE 5 [get_ports a]\n'
    + 'set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS18 } [get_ports clk]\nset_property PACKAGE_PIN W5 [get_ports c]\n';
  assert.deepEqual((await check('basys3', x, [port('a'), port('clk', 1, 'in'), port('c'), port('d')])).filter(m => !/another board's/.test(m)), [
    'warning:2: IOSTANDARD LVFOO of a: not an I/O standard Silinx knows of the Artix-7 (LVTTL, LVCMOS33, LVCMOS25, LVCMOS18…)',
    'error:3: DRIVE 5 of a: 2, 4, 6, 8, 12, 16 or 24 mA',
    'error:4: IOSTANDARD LVCMOS18 of clk: the pin W5 (clk) is in a bank at 3.3 V on the Digilent Basys 3 (LVCMOS33), not 1.8 V',
    'error:5: get_ports c: the pin W5 is given to clk too (line 4)', 'warning:5: 1 port bit(s) of \'t\' have no pin (get_ports): d']);
  // (a pin given again: its last alone, as Vivado runs the commands in order; a loop's pins are not read: none said missing)
  assert.deepEqual(await check('basys3', 'set_property PACKAGE_PIN W5 [get_ports a]\nset_property PACKAGE_PIN U16 [get_ports a]\nset_property PACKAGE_PIN W5 [get_ports clk]\n', [port('a'), port('clk', 1, 'in')]), []);
  assert.deepEqual(await check('basys3', 'set_property PACKAGE_PIN W5 [get_ports clk]\nforeach i {0 1} {\n  set_property PACKAGE_PIN U16 [get_ports led[$i]]\n}\n', [port('clk', 1, 'in'), port('led', 2)]), []);
});

test('#10807 a whole bus given a pin in an LPF, a CST and a CCF is no port of one bit', async () => {
  const led = [port('led', 2)], said = c => `warning:1: ${c} led: the top has no such port of one bit: a pin goes to a bit of led, as led[0]`;
  const none = c => `warning:1: 2 port bit(s) of 't' have no pin (${c}): led[0], led[1]`;
  assert.deepEqual(await check('ulx3s', 'LOCATE COMP "led" SITE "B2";\n', led), [said('LOCATE COMP'), none('LOCATE COMP')]);
  assert.deepEqual(await check('tangnano9k', 'IO_LOC "led" 10;\n', led), [said('IO_LOC'), none('IO_LOC')]);
  assert.deepEqual(await check('gatemate-evb', 'NET "led" Loc = "IO_EB_B1";\n', led), [said('NET'), none('NET')]);
});

test('#10808 Auto-assign leaves out a pin another net stays on: the next one, or none, said', async () => {
  const r = resolveBoard('basys2'), b = { ...r.board, resources: r.resources, device: r.device }, z = port('z', 1, 'inout');
  const plan = (more) => planPins({ device: b.device, board: b, top: 't', ports: [z, port('led', 8)], generics: [], auto: true, ...more });
  const locs = p => Object.fromEntries(Object.entries(p.assignments).map(([n, a]) => [n, a.loc]));
  const want = { z: 'M5', 'led<0>': 'M11', 'led<1>': 'P7', 'led<2>': 'P6', 'led<3>': 'N5', 'led<4>': 'N4', 'led<5>': 'P4', 'led<6>': 'G1' };
  for (const more of [{ text: 'NET "z" LOC = "M5" ;\n' }, { text: null, pins: { z: 'M5' } }]) {
    const p = plan(more);
    assert.deepEqual(locs(p), want);
    assert.deepEqual(p.unassigned, ['led<7>']);
  }
  // (one bit: the next LED; with nothing on the pins, as before)
  assert.equal(planPins({ device: b.device, board: b, top: 't', ports: [z, port('led')], generics: [], auto: true, text: null, pins: { z: 'M5' } }).assignments.led.loc, 'M11');
  assert.equal(plan({ text: null }).assignments['led<0>'].loc, 'M5');
});

test('#10807 pin_planning refuses a pin the package has not', async () => {
  const r = resolveBoard('basys2'), pinNames = await packagePinNames(r.device);
  assert.throws(() => planPins({ device: r.device, board: null, top: 't', ports: [port('a')], text: null, pins: { a: 'ZZ9' }, pinNames }), /^Error: ZZ9 is not a user I\/O pin of the cp132 package\.$/);
});
