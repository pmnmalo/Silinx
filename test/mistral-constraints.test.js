// The Cyclone V's constraints as nextpnr-mistral takes them (packages/silinx-fpga/src/mistral-constraints.js): a weak pull-up,
// 3.3-V LVTTL or LVCMOS and an output's current strength given to it (#9320), another I/O standard, current or instance
// assignment said not applied, port by port (#9310); an assignment to a whole bus or a pattern given to each bit (#9311); a
// line the reader does not understand said, but the Quartus project's set_global_assignment (#9312); each clock judged against
// its own period (#9313); a clock of no port said, and left out (#9314). Then the DE0-CV's blinky-fpga built with such lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { mistralConstraints } from '../packages/silinx-fpga/src/mistral-constraints.js';
import { readQsf } from '../packages/silinx-fpga/src/qsf.js';
import { MISTRAL_TARGETS, exampleProject, silinxFlow } from './examples-lib.mjs';

const BITS = ['clk', 'sw[0]', 'sw[1]', 'led[0]', 'led[1]', 'led[2]', 'btn[0]', 'btn[1]'].map(name => ({ name }));
const model = (assignments, other = [], clocks = []) => ({ assignments, other, clocks, netStatements: [] });

const notTaken = (port, standard) => `the port ${port}'s IO_STANDARD "${standard}" is not applied: nextpnr-mistral takes 3.3-V LVTTL and 3.3-V LVCMOS only; the pin is built as 3.3-V LVTTL.`;
const notStrength = (port, ma, takes, drives) => `the port ${port}'s CURRENT_STRENGTH_NEW ${ma} is not applied: nextpnr-mistral takes ${takes}; the pin drives at ${drives} mA.`;
const strength = (ma, to) => `set_instance_assignment -name CURRENT_STRENGTH_NEW ${ma} -to ${to}`;

test('#9320 a weak pull-up, 3.3-V LVTTL and 3.3-V LVCMOS: given to nextpnr-mistral, nothing said; #9310 another standard: said, the pin given the default', () => {
  const r = mistralConstraints(model({ clk: { loc: 'PIN_M9', iostandard: '3.3-V LVTTL' }, 'led[0]': { loc: 'PIN_AA2', iostandard: '2.5 V' }, 'led[1]': { iostandard: '3.3-V LVCMOS' }, 'sw[0]': { pull: 'up' }, 'sw[1]': { iostandard: '3.3-v lvttl' } }), BITS, 'top.qsf');
  assert.deepEqual(r.warnings, [notTaken('led[0]', '2.5 V')]);
  assert.deepEqual(r.model.assignments, { clk: { loc: 'PIN_M9', iostandard: '3.3-V LVTTL' }, 'led[0]': { loc: 'PIN_AA2', iostandard: '3.3-V LVTTL' }, 'led[1]': { iostandard: '3.3-V LVCMOS' }, 'sw[0]': { pull: 'up' }, 'sw[1]': { iostandard: '3.3-v lvttl' } });
});

test('#9320 an output\'s current strength: 4, 8 and 16 mA at 3.3-V LVTTL, 2 mA at 3.3-V LVCMOS, a bus\'s each bit\'s; another said, and not given', () => {
  const r = mistralConstraints(model({ 'led[2]': { iostandard: '3.3-V LVCMOS' } }, [strength('8MA', 'led'), strength('4mA', 'led[1]'), strength('2MA', 'led[2]')]), BITS);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.model.other, [strength('8MA', 'led[0]'), strength('4MA', 'led[1]'), strength('2MA', 'led[2]')]);
  const bad = mistralConstraints(model({ 'led[1]': { iostandard: '3.3-V LVCMOS' }, 'led[2]': { iostandard: '1.8 V' } }, [strength('12MA', 'led[*]'), strength('"MAXIMUM CURRENT"', 'led[0]')]), BITS);
  assert.deepEqual(bad.warnings, [notStrength('led[0]', 'MAXIMUM CURRENT', '4, 8, 16 mA at 3.3-V LVTTL', 16), notStrength('led[1]', '12MA', '2 mA at 3.3-V LVCMOS', 2),
    notTaken('led[2]', '1.8 V'), notStrength('led[2]', '12MA', '4, 8, 16 mA at 3.3-V LVTTL', 16)]);
  assert.deepEqual(bad.model.other, []);
  // (a bus of one bit, btn[0] for nextpnr's btn)
  assert.deepEqual(mistralConstraints(model({}, [strength('8MA', 'q[0]')]), [{ name: 'q', bit: 'q[0]' }]).model.other, [strength('8MA', 'q')]);
});

test('#9311 an assignment to a whole bus or a pattern: each bit\'s; a bit\'s own first, then the bus\'s, then the pattern\'s, an OFF against an ON too', () => {
  const r = mistralConstraints(model({ led: { iostandard: '1.8 V' }, 'led[1]': { iostandard: '3.3-V LVTTL' } }, ['set_instance_assignment -name WEAK_PULL_UP_RESISTOR ON -to btn[*]']), BITS);
  assert.deepEqual(r.model.assignments, { 'led[0]': { iostandard: '3.3-V LVTTL' }, 'led[1]': { iostandard: '3.3-V LVTTL' }, 'led[2]': { iostandard: '3.3-V LVTTL' }, 'btn[0]': { pull: 'up' }, 'btn[1]': { pull: 'up' } });
  assert.deepEqual(r.warnings, [notTaken('led[0]', '1.8 V'), notTaken('led[2]', '1.8 V')]);
  // (as the QSF's reader gives them, its bits' names, sw<0>, made nextpnr's as the flow does)
  const pulls = lines => {
    const m = readQsf(lines.map(([v, to]) => `set_instance_assignment -name WEAK_PULL_UP_RESISTOR ${v} -to ${to}`).join('\n'));
    return mistralConstraints({ ...m, assignments: Object.fromEntries(Object.entries(m.assignments).map(([n, a]) => [n.replace(/<(\d+)>$/, '[$1]'), a])) }, BITS).model.assignments;
  };
  assert.deepEqual(pulls([['OFF', 'sw[0]'], ['ON', 'sw']]), { 'sw[0]': { pull: null }, 'sw[1]': { pull: 'up' } });
  assert.deepEqual(pulls([['ON', 'btn'], ['OFF', 'btn[*]']]), { 'btn[0]': { pull: 'up' }, 'btn[1]': { pull: 'up' } });
});

test('#9312 the lines the reader keeps as they are: an instance assignment said as its ports\', another line as itself, set_global_assignment not; none given to nextpnr', () => {
  const r = mistralConstraints(model({}, ['set_instance_assignment -name SLEW_RATE 1 -to sw', 'set_global_assignment -name FAMILY "Cyclone V"',
    'set_instance_assignment -name SLEW_RATE 1 -to nosuch', strength('8MA', 'nosuch'), 'set_false_path -from a -to b']), BITS, 'top.qsf');
  assert.deepEqual(r.warnings, ['the port sw[0]\'s SLEW_RATE 1 is not applied: nextpnr-mistral does not read it.', 'the port sw[1]\'s SLEW_RATE 1 is not applied: nextpnr-mistral does not read it.',
    'top.qsf: "set_instance_assignment -name SLEW_RATE 1 -to nosuch" is not read by the Silinx toolchain: it changes nothing.',
    `top.qsf: "${strength('8MA', 'nosuch')}" is not read by the Silinx toolchain: it changes nothing.`,
    'top.qsf: "set_false_path -from a -to b" is not read by the Silinx toolchain: it changes nothing.']);
  assert.deepEqual(r.model.other, []);
});

test('#9314 a clock of no port: said, and left out of the clocks', () => {
  const clocks = [{ net: 'clk', period: 20, duty: 50 }, { net: 'nosuch', period: 10, duty: 50, name: 'ghost' }];
  const r = mistralConstraints(model({}, [], clocks), BITS, 'top.qsf');
  assert.deepEqual(r.model.clocks, [clocks[0]]);
  assert.deepEqual(r.warnings, ['the clock ghost (create_clock in top.qsf) is on nosuch, which is no port of the design: it constrains nothing.']);
});

test('#9310-#9314 the DE0-CV\'s blinky-fpga with such lines: those not applied said, the same .rbf; those applied (#9320) not, another .rbf; its clock judged against its own 50 MHz', { timeout: 600000 }, async () => {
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
    const lines = await build('lines', ['set_instance_assignment -name IO_STANDARD "2.5 V" -to led[0]', strength('12MA', 'led[1]'), 'set_instance_assignment -name SLEW_RATE 1 -to led[2]',
      'set_global_assignment -name FAMILY "Cyclone V"', 'set_instance_assignment -name IO_STANDARD "1.8 V" -to an[0]',
      '# create_clock -name {ghost} -period 10.000 [get_ports {nosuch}]', '# create_clock -name {fast} -period 5.000 [get_ports {sw[1]}]', ''].join('\n'));
    const pulled = await build('pulled', 'set_instance_assignment -name WEAK_PULL_UP_RESISTOR ON -to sw[0]\n');
    const driven = await build('driven', `${strength('8MA', 'led[1]')}\n`);
    for (const { job } of [plain, pulled, driven]) assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
    assert.deepEqual(lines.job.lines.filter(l => /warning/i.test(l)), [notTaken('led[0]', '2.5 V'), notStrength('led[1]', '12MA', '4, 8, 16 mA at 3.3-V LVTTL', 16),
      notTaken('an[0]', '1.8 V'), 'the port led[2]\'s SLEW_RATE 1 is not applied: nextpnr-mistral does not read it.',
      'the clock ghost (create_clock in top.qsf) is on nosuch, which is no port of the design: it constrains nothing.'].map(w => `WARNING:Place - ${w}`));
    // (clk against its own 50 MHz, not sw[1]'s 200 MHz, nextpnr's target)
    for (const { job } of [plain, lines, pulled, driven]) assert.deepEqual(job.lines.filter(l => /^Clock /.test(l)).map(l => l.replace(/[\d.]+ MHz \(/, 'N MHz (')), ['Clock clk: N MHz (met, 50 MHz asked)']);
    assert.equal(lines.rbf, plain.rbf);
    assert.equal(new Set([plain.rbf, pulled.rbf, driven.rbf]).size, 3);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
