// The Cyclone V's constraints as nextpnr-mistral takes them (packages/silinx-fpga/src/mistral-constraints.js): an I/O
// standard other than 3.3-V LVTTL, a weak pull-up and any other instance assignment said not applied, port by port (#9310);
// an assignment to a whole bus or a pattern given to each bit (#9311); a line the reader does not understand said, but the
// Quartus project's set_global_assignment (#9312); each clock judged against its own period (#9313); a clock of no port said,
// and left out (#9314). Then the DE0-CV's blinky-fpga built with such lines: the warnings, the clock's line, the same .rbf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { mistralConstraints } from '../packages/silinx-fpga/src/mistral-constraints.js';
import { MISTRAL_TARGETS, exampleProject, silinxFlow } from './examples-lib.mjs';

const BITS = ['clk', 'sw[0]', 'sw[1]', 'led[0]', 'led[1]', 'led[2]', 'btn[0]', 'btn[1]'].map(name => ({ name }));
const model = (assignments, other = [], clocks = []) => ({ assignments, other, clocks, netStatements: [] });

test('#9310 an I/O standard other than 3.3-V LVTTL and a weak pull-up: not applied, said port by port; 3.3-V LVTTL said nothing of', () => {
  const r = mistralConstraints(model({ clk: { loc: 'PIN_M9', iostandard: '3.3-V LVTTL' }, 'led[0]': { loc: 'PIN_AA2', iostandard: '2.5 V' }, 'sw[0]': { pull: 'up' }, 'sw[1]': { iostandard: '3.3-v lvttl' } }), BITS, 'top.qsf');
  assert.deepEqual(r.warnings, ['the port sw[0]\'s WEAK_PULL_UP_RESISTOR ON is not applied: nextpnr-mistral leaves every pin\'s weak pull-up off.',
    'the port led[0]\'s IO_STANDARD "2.5 V" is not applied: nextpnr-mistral writes every pin as 3.3-V LVTTL.']);
  assert.deepEqual(mistralConstraints(model({ clk: { loc: 'PIN_M9', iostandard: '3.3-V LVTTL' } }), BITS).warnings, []);
});

test('#9311 an assignment to a whole bus or a pattern: each bit\'s, a bit\'s own assignment first; every value given said', () => {
  const r = mistralConstraints(model({ led: { iostandard: '1.8 V' }, 'led[1]': { iostandard: '3.3-V LVTTL' } }, ['set_instance_assignment -name WEAK_PULL_UP_RESISTOR ON -to btn[*]']), BITS);
  assert.deepEqual(r.model.assignments, { 'led[0]': { iostandard: '1.8 V' }, 'led[1]': { iostandard: '3.3-V LVTTL' }, 'led[2]': { iostandard: '1.8 V' }, 'btn[0]': { pull: 'up' }, 'btn[1]': { pull: 'up' } });
  // (led[1]'s own 3.3-V LVTTL takes it, but the bus's 1.8 V was asked of it too, and nextpnr-mistral applies neither)
  assert.deepEqual(r.warnings, ['the port led[0]\'s IO_STANDARD "1.8 V" is not applied: nextpnr-mistral writes every pin as 3.3-V LVTTL.',
    'the port led[1]\'s IO_STANDARD "1.8 V" is not applied: nextpnr-mistral writes every pin as 3.3-V LVTTL.',
    'the port led[2]\'s IO_STANDARD "1.8 V" is not applied: nextpnr-mistral writes every pin as 3.3-V LVTTL.',
    'the port btn[0]\'s WEAK_PULL_UP_RESISTOR ON is not applied: nextpnr-mistral leaves every pin\'s weak pull-up off.',
    'the port btn[1]\'s WEAK_PULL_UP_RESISTOR ON is not applied: nextpnr-mistral leaves every pin\'s weak pull-up off.']);
});

test('#9312 the lines the reader keeps as they are: an instance assignment said as its ports\', another line as itself, set_global_assignment not', () => {
  const r = mistralConstraints(model({}, ['set_instance_assignment -name CURRENT_STRENGTH_NEW 8MA -to led[1]', 'set_instance_assignment -name SLEW_RATE 1 -to sw',
    'set_global_assignment -name FAMILY "Cyclone V"', 'set_instance_assignment -name SLEW_RATE 1 -to nosuch', 'set_false_path -from a -to b']), BITS, 'top.qsf');
  assert.deepEqual(r.warnings, ['the port led[1]\'s CURRENT_STRENGTH_NEW 8MA is not applied: nextpnr-mistral does not read it.',
    'the port sw[0]\'s SLEW_RATE 1 is not applied: nextpnr-mistral does not read it.', 'the port sw[1]\'s SLEW_RATE 1 is not applied: nextpnr-mistral does not read it.',
    'top.qsf: "set_instance_assignment -name SLEW_RATE 1 -to nosuch" is not read by the Silinx toolchain: it changes nothing.',
    'top.qsf: "set_false_path -from a -to b" is not read by the Silinx toolchain: it changes nothing.']);
});

test('#9314 a clock of no port: said, and left out of the clocks', () => {
  const clocks = [{ net: 'clk', period: 20, duty: 50 }, { net: 'nosuch', period: 10, duty: 50, name: 'ghost' }];
  const r = mistralConstraints(model({}, [], clocks), BITS, 'top.qsf');
  assert.deepEqual(r.model.clocks, [clocks[0]]);
  assert.deepEqual(r.warnings, ['the clock ghost (create_clock in top.qsf) is on nosuch, which is no port of the design: it constrains nothing.']);
});

test('#9310-#9314 the DE0-CV\'s blinky-fpga with such lines: each said, its clock judged against its own 50 MHz, the same .rbf', { timeout: 600000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mistral-constraints-'));
  process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
  try {
    const build = async (variant, extra) => {
      const { dir, project } = exampleProject('blinky-fpga', MISTRAL_TARGETS.find(t => t.board === 'de0-cv'), path.join(tmp, variant));
      if (extra) fs.appendFileSync(path.join(dir, project.constraints), extra);
      const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'trce', 'bitgen']);
      assert.equal(job.status, 'ok', job.lines.slice(-10).join('\n'));
      return { job, rbf: crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, 'build', `${project.top}.rbf`))).digest('hex') };
    };
    const plain = await build('plain', '');
    const lines = await build('lines', ['set_instance_assignment -name WEAK_PULL_UP_RESISTOR ON -to sw[0]', 'set_instance_assignment -name IO_STANDARD "2.5 V" -to led[0]',
      'set_instance_assignment -name CURRENT_STRENGTH_NEW 8MA -to led[1]', 'set_global_assignment -name FAMILY "Cyclone V"',
      'set_instance_assignment -name IO_STANDARD "1.8 V" -to an', 'set_instance_assignment -name WEAK_PULL_UP_RESISTOR ON -to btn[*]',
      '# create_clock -name {ghost} -period 10.000 [get_ports {nosuch}]', '# create_clock -name {fast} -period 5.000 [get_ports {sw[1]}]', ''].join('\n'));
    assert.deepEqual(plain.job.lines.filter(l => /warning/i.test(l)), []);
    assert.deepEqual(lines.job.lines.filter(l => /warning/i.test(l)), [
      'WARNING:Place - the port sw[0]\'s WEAK_PULL_UP_RESISTOR ON is not applied: nextpnr-mistral leaves every pin\'s weak pull-up off.',
      ...['btn[0]', 'btn[1]'].map(b => `WARNING:Place - the port ${b}'s WEAK_PULL_UP_RESISTOR ON is not applied: nextpnr-mistral leaves every pin's weak pull-up off.`),
      'WARNING:Place - the port led[0]\'s IO_STANDARD "2.5 V" is not applied: nextpnr-mistral writes every pin as 3.3-V LVTTL.',
      ...[0, 1, 2, 3].map(i => `WARNING:Place - the port an[${i}]'s IO_STANDARD "1.8 V" is not applied: nextpnr-mistral writes every pin as 3.3-V LVTTL.`),
      'WARNING:Place - the port led[1]\'s CURRENT_STRENGTH_NEW 8MA is not applied: nextpnr-mistral does not read it.',
      'WARNING:Place - the clock ghost (create_clock in top.qsf) is on nosuch, which is no port of the design: it constrains nothing.']);
    // (clk against its own 50 MHz, not sw[1]'s 200 MHz, nextpnr's target)
    for (const { job } of [plain, lines]) assert.deepEqual(job.lines.filter(l => /^Clock /.test(l)).map(l => l.replace(/[\d.]+ MHz \(/, 'N MHz (')), ['Clock clk: N MHz (met, 50 MHz asked)']);
    assert.equal(lines.rbf, plain.rbf);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
