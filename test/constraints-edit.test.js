// A constraints file edited in place (core/constraints-edit.js, #10805, #10804, #10803): only the lines of what changed, in a
// UCF and an XDC, then in the other six formats: comments, order, line ends, wildcards and whole buses, configuration, clocks; Tcl's loops, conditions and
// filters refused with their line; the repository's own files edited, every other line there; a bench device's pins the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { editPins, writeEdited, readToEdit, covers, boardConfigLeft } from '../core/constraints-edit.js';
import { unitsOf } from '../core/constraints-units.js';
import { readPins } from '../core/constraints-format.js';
import { planPins } from '../core/pin-planning.js';
import { pinsText } from '../core/bench-constraints.js';
import { resolveBoard } from '../server/devices.js';

// (the module picks the language from localStorage when it loads)
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;

const boardOf = id => { const r = resolveBoard(id); return { ...r.board, resources: r.resources, device: r.device }; };
const BASYS2 = boardOf('basys2'), BASYS3 = boardOf('basys3');
// (its bank voltage alone of its configuration, to tell a file's lines from those added)
const VOLTS = { ...BASYS3, xdc: { ...BASYS3.xdc, config: { CFGBVS: 'VCCO', CONFIG_VOLTAGE: '3.3' } } };
const PORTS = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'sw', dir: 'in', width: 2, msb: 1, lsb: 0 }, { name: 'led', dir: 'out', width: 4, msb: 3, lsb: 0 }];
// the text after `f` changes its model
const edit = (board, text, f = () => {}) => {
  const m = structuredClone(readPins(board.device, text, { ports: PORTS }));
  f(m.assignments, m);
  return editPins(board.device, text, { ports: PORTS, assignments: m.assignments, clocks: m.clocks, board });
};
const ucf = (text, f) => edit(BASYS2, text, f), xdc = (text, f) => edit(VOLTS, text, f);

const UCF = `# my board, rev. B
NET "clk"    LOC = "B8" ; # the oscillator
# the LEDs, slow
NET "led<*>" SLEW = SLOW ;
NET "led<0>" LOC = "M5" ;  # the first
# NET "led<1>" LOC = "" ;  # unassigned

NET "clk" TNM_NET = "clk" ;   # 50 MHz
TIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50% ;
INST "u1" AREA_GROUP = "a" ;
`;

test('a UCF: nothing changed, the same byte for byte; a pin moved, given and taken off: its line alone (#10805)', () => {
  assert.equal(ucf(UCF), UCF);
  assert.equal(ucf(UCF, a => { a['led<0>'].loc = 'P7'; }), UCF.replace('"M5" ;  #', '"P7" ;  #'));
  assert.equal(ucf(UCF, a => { a['led<1>'] = { loc: 'M11' }; }), UCF.replace('# NET "led<1>" LOC = "" ;  # unassigned', 'NET "led<1>" LOC = "M11" ;'));
  assert.equal(ucf(UCF, a => { a['led<2>'] = { loc: 'P7' }; }), UCF.replace('# the first\n', '# the first\nNET "led<2>" LOC = "P7" ;\n'));
  const off = ucf(UCF, a => { delete a['led<0>']; });
  assert.equal(off, UCF.replace('NET "led<0>" LOC = "M5" ;  #', '# NET "led<0>" LOC = "" ;  # unassigned  #'));
  // (and back on its pin: the file as it was)
  assert.equal(ucf(off, a => { a['led<0>'] = { loc: 'M5' }; }), UCF);
});

test('a UCF: statements on one line, over several, CRLF, no line end at the end, a pin given twice', () => {
  const t1 = 'NET "clk" LOC = "B8" ; NET "led<0>" LOC = "M5" ; # x\r\nNET "led<1>"\r\n  LOC = "M11" ; # y\r\n# end';
  assert.equal(ucf(t1, a => { a['led<0>'].loc = 'P7'; a['led<1>'].loc = 'P6'; }), 'NET "clk" LOC = "B8" ; NET "led<0>" LOC = "P7" ; # x\r\nNET "led<1>" LOC = "P6" ; # y\r\n# end');
  assert.equal(ucf('NET "led<0>" LOC = "M5" ;\n# c\nNET "led<0>" LOC = "M11" ;', a => { a['led<0>'].loc = 'P7'; }), '# c\nNET "led<0>" LOC = "P7" ;');
  // (the last pin taken off as another is given: two lines, not one)
  assert.equal(edit({ ...BASYS3, xdc: null }, 'set_property PACKAGE_PIN W5 [get_ports clk]\n# end\n', a => { delete a.clk; a['led<0>'] = { loc: 'U16', iostandard: 'LVCMOS33' }; }),
    'set_property -dict { PACKAGE_PIN U16 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]\n# end\n');
});

test('a property of several pins stays, and the pin changed has the last word: after it, where both set it (#10804)', () => {
  // (the wildcard before: the line stays where it is; after: the pin's goes after the last)
  assert.equal(ucf(UCF, a => { a['led<0>'].slew = 'fast'; }), UCF.replace('LOC = "M5" ;', 'LOC = "M5" | SLEW = FAST ;'));
  const late = 'NET "led<0>" LOC = "M5" ;\nNET "led<*>" SLEW = SLOW ;\nNET "clk" LOC = "B8" ;\n';
  assert.equal(ucf(late, a => { a['led<0>'].slew = 'fast'; }), 'NET "led<*>" SLEW = SLOW ;\nNET "clk" LOC = "B8" ;\nNET "led<0>" LOC = "M5" | SLEW = FAST ;\n');
  // an XDC's whole bus: its I/O standard is the bits', not the board's
  const x = 'set_property IOSTANDARD LVCMOS18 [get_ports led]\nset_property PACKAGE_PIN U16 [get_ports {led[0]}]\n# Configuration\nset_property CFGBVS GND [current_design]\nset_property CONFIG_VOLTAGE 1.8 [current_design]\n';
  assert.equal(xdc(x, a => { a['led<1>'] = { loc: 'E19' }; }), x.replace('{led[0]}]\n', '{led[0]}]\nset_property -dict { PACKAGE_PIN E19 } [get_ports {led[1]}]\n'));
  // (several named one by one: the one changed leaves the line)
  assert.equal(xdc('set_property IOSTANDARD LVCMOS33 [get_ports {led[0] led[1]}]\n' + x.slice(x.indexOf('# Conf')), a => { a['led<0>'].iostandard = 'LVCMOS25'; }).split('\n').slice(0, 2).join('\n'),
    'set_property -dict { IOSTANDARD LVCMOS25 } [get_ports {led[0]}]\nset_property -dict { IOSTANDARD LVCMOS33 } [get_ports {led[1]}]');
  assert.deepEqual([covers('ucf', 'led<*>', 'led<0>'), covers('ucf', 'led', 'led<0>'), covers('xdc', 'led', 'led<0>'), covers('xdc', 'led[*]', 'led<0>'), covers('xdc', 'le', 'led<0>')], [true, false, true, true, false]);
});

test('an XDC\'s configuration stays; the board\'s added where the file has none, CFGBVS and CONFIG_VOLTAGE together (#10803)', () => {
  const x = '# mine\nset_property CONFIG_VOLTAGE 1.8 [current_design]\nset_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports clk]; # osc\n';
  assert.equal(xdc(x, a => { a.clk.loc = 'U16'; }), x.replace('W5', 'U16').replace('[get_ports clk]', '[get_ports {clk}]'));
  // (none in the file: the board's, all of them, after the rest)
  assert.ok(edit(BASYS3, 'set_property PACKAGE_PIN W5 [get_ports clk]\n', a => { a.clk.loc = 'U16'; }).endsWith(`\n\n# Configuration\n${Object.entries(BASYS3.xdc.config).map(([k, v]) => `set_property ${k} ${v} [current_design]\n`).join('')}`));
  assert.deepEqual(boardConfigLeft(BASYS3, {}), BASYS3.xdc.config);
  assert.deepEqual(boardConfigLeft(BASYS3, { CFGBVS: 'GND' }), Object.fromEntries(Object.entries(BASYS3.xdc.config).filter(([k]) => !['CFGBVS', 'CONFIG_VOLTAGE'].includes(k))));
  // with no board: the file's
  const m = readPins(BASYS3.device, x);
  assert.match(editPins(BASYS3.device, x, { ports: PORTS, assignments: { clk: { ...m.assignments.clk, loc: 'U16' } }, clocks: [] }), /^set_property CONFIG_VOLTAGE 1\.8 \[current_design\]$/m);
  // (pin_planning's, its whole path)
  assert.match(planPins({ device: BASYS3.device, board: BASYS3, top: 'top', ports: PORTS, text: x, pins: { 'led<0>': 'U16' } }).text, /^# mine\nset_property CONFIG_VOLTAGE 1\.8 \[current_design\]\n/);
});

test('a clock\'s period changed, taken off and given: its own statement; a TIMESPEC of a group no NET defines gets it', () => {
  assert.equal(ucf(UCF, (a, m) => { m.clocks[0].period = 10; }), UCF.replace('20 ns', '10 ns'));
  assert.equal(ucf(UCF, (a, m) => { m.clocks = []; }), UCF.replace('NET "clk" TNM_NET = "clk" ;   # 50 MHz\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50% ;\n', '# 50 MHz\n'));
  assert.equal(ucf('NET "clk" LOC = "B8" ;\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50% ;\n', (a, m) => { m.clocks = [{ net: 'clk', period: 20 }]; }),
    'NET "clk" LOC = "B8" ;\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50% ;\nNET "clk" TNM_NET = "clk" ;\n');
  const x = 'create_clock -name sys -period 10 [get_ports clk]\nset_property CFGBVS GND [current_design]\n';
  assert.equal(xdc(x, (a, m) => { m.clocks[0].period = 8; }), x.replace(/^.*\n/, 'create_clock -add -name sys -period 8.000 -waveform {0.000 4.000} [get_ports {clk}]\n'));
});

test('an XDC\'s pin set in a loop, a condition or by a filter: refused with its line when it may be the one changed, else left', () => {
  const loop = '# x\nforeach i {0 1} { set_property PACKAGE_PIN U16 [get_ports led[$i]] }\nset_property PACKAGE_PIN W5 [get_ports clk]\n';
  assert.throws(() => xdc(loop, a => { a['led<0>'] = { loc: 'E19' }; }), /^Error: line 2: a pin set inside 'foreach' may be led<0>'s: change it in the text$/);
  assert.throws(() => xdc('set_property PACKAGE_PIN U16 [get_ports -filter {NAME =~ led*}]\n', a => { a.clk = { loc: 'W5' }; }),
    /^Error: line 1: the ports this command sets cannot be told, clk may be one: change it in the text$/);
  const cond = 'if {1} { set_property PACKAGE_PIN U16 [get_ports {led[0]}] }\n';
  assert.ok(xdc(cond, a => { a.clk = { loc: 'W5' }; }).startsWith(`${cond}set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports {clk}]\n`));
  // (a loop or a condition over several lines, a command to its closing bracket: read, its pin refused with its true reason, another left)
  const many = '# x\nforeach i {0 1} {\n  # each\n  set_property PACKAGE_PIN U16 [get_ports led[$i]]\n}\nset_property PACKAGE_PIN W5 [get_ports clk]\n';
  assert.throws(() => xdc(many, a => { a['led<0>'] = { loc: 'E19' }; }), /^Error: line 2: a pin set inside 'foreach' may be led<0>'s: change it in the text$/);
  assert.ok(xdc(many.replace('led[$i]', '{led[1]}'), a => { a.clk.loc = 'V5'; }).startsWith(many.replace('led[$i]', '{led[1]}').split('set_property PACKAGE_PIN W5')[0]));
  const cond2 = 'if {1} {\n  set_property PACKAGE_PIN U16 [get_ports {led[0]}]\n}\n';
  assert.throws(() => xdc(cond2, a => { a['led<0>'] = { loc: 'E19' }; }), /^Error: line 1: a pin set inside 'if' may be led<0>'s: change it in the text$/);
  const ports = 'set_property IOSTANDARD LVCMOS33 [get_ports {\n  led[0]\n  led[1]\n}]\n';
  assert.deepEqual(readPins(BASYS3.device, ports).assignments, { 'led<0>': { iostandard: 'LVCMOS33' }, 'led<1>': { iostandard: 'LVCMOS33' } });
  assert.ok(xdc(ports, a => { a['led<2>'] = { loc: 'U19' }; }).startsWith(`${ports}set_property -dict { PACKAGE_PIN U19 IOSTANDARD LVCMOS33 } [get_ports {led[2]}]\n`));
});

test('the refusals said in Portuguese, each with its line', () => {
  const say = e => t(`I/O Pin Planning: top.ucf not changed: ${e}`);
  assert.match(say('line 3: missing \';\' after LOC = "B8" (before \'NET\')'), /top\.ucf não foi alterado: linha 3: falta um ';' depois de LOC = "B8" \(antes de 'NET'\)$/);
  assert.match(say("line 2: a pin set inside 'foreach' may be led<0>'s: change it in the text"), /linha 2: um pino dado dentro de um 'foreach' pode ser o de led<0>: altere-o no texto$/);
  assert.match(say('line 1: the ports this command sets cannot be told, clk may be one: change it in the text'), /linha 1: não se sabe que portos este comando altera, clk pode ser um deles: altere-o no texto$/);
});

test('the repository\'s UCF and XDC files: a pin moved, one taken off, one given; every other line there, the pins as asked', () => {
  const files = execFileSync('git', ['ls-files', '*.ucf', '*.xdc'], { encoding: 'utf8' }).trim().split('\n');
  let n = 0;
  for (const f of files) {
    const text = `# mine\n${readFileSync(f, 'utf8')}`, device = (/\.ucf$/.test(f) ? BASYS2 : BASYS3).device;
    let m;
    try { m = readToEdit(device, text); } catch { continue; }   // (a test's own of an error)
    assert.equal(editPins(device, text, m), text, f);
    const nets = Object.keys(m.assignments);
    if (nets.length < 2 || nets.some(x => /[*?]/.test(x))) continue;
    const want = structuredClone(m.assignments);
    want[nets[0]].loc = 'A9'; delete want[nets.at(-1)]; want['zz<3>'] = { loc: 'B9' };
    const out = editPins(device, text, { assignments: want, clocks: m.clocks }), got = readPins(device, out).assignments;
    assert.deepEqual(Object.fromEntries(Object.entries(got).map(([k, a]) => [k, a.loc])), Object.fromEntries(Object.entries(want).map(([k, a]) => [k, a.loc])), f);
    const bare = [nets[0], nets.at(-1)].map(x => x.replace(/<\d+>$/, ''));
    for (const l of text.split('\n')) if (!bare.some(b => l.includes(b))) assert.ok(out.includes(l), `${f}: ${l}`);
    n++;
  }
  assert.ok(n > 20, `${n} files`);
});

// the other six formats, each a file written by hand: a comment at each line's end, a setting the interface does not show, a bus's or a
// pattern's property, statements over several lines or several on one
const SIX = {
  icebreaker: '# mine\nset_io -nowarn -pullup no   led[0]   11  # first\nset_io led[1] 37\n\nset_frequency clk 12 # MHz\n',
  ulx3s: '# mine\nBLOCK RESETPATHS;\nLOCATE COMP "led[0]" SITE "B2"; // first\nIOBUF PORT "led[0]" PULLMODE=NONE IO_TYPE=LVCMOS33 DRIVE=4 OPENDRAIN=ON; # keep\nLOCATE COMP "led[1]"\n  SITE "C2"; IOBUF PORT "led[1]" IO_TYPE=LVCMOS33;\nIOBUF PORT "led" DRIVE=8;\nFREQUENCY NET "clk" 25 MHZ;\n',
  tangnano9k: '// mine\nIO_LOC  "led[0]"  10;  // first\nIO_PORT "led[0]" PULL_MODE=UP DRIVE=8 IO_TYPE=LVCMOS18 BANK_VCCIO=1.8;\nIO_LOC "led[1]" 11; IO_PORT "led[1]" IO_TYPE=LVCMOS18;\n// create_clock -name ck -period 37.037 [get_ports {clk}]\n',
  'gatemate-evb': '# mine\nPin_out "led[0]" Loc = "IO_EB_B1" | DRIVE=3 | SLEW=slow; # first\nPin_out "led[1]" Loc = "IO_EB_B2"\n  | DRIVE=3;\n# create_clock -name ck -period 100.000 [get_ports {clk}]\n',
  'crosslink-nx-evn': '# mine\nldc_set_location -site {E13} [get_ports {led[0]}] # first\nldc_set_port -iobuf {PULLMODE=UP IO_TYPE=LVCMOS33 HYSTERESIS=ON} [get_ports {led[0] led[1]}]\nldc_set_location -site {E14} [get_ports {\n  led[1]\n}] ;# second\nldc_set_sysconfig {MASTER_SPI_PORT=DISABLE}\ncreate_clock -name {ck} -period 83.333 [get_ports clk]\n',
  'de10-lite': '# mine\nset_global_assignment -name FAMILY "MAX 10"\nset_location_assignment PIN_A8 -to led[0] ;# first\nset_instance_assignment -name IO_STANDARD "3.3-V LVTTL" -to led[0]\nset_instance_assignment -name IO_STANDARD "2.5 V" -to led\nset_location_assignment PIN_A9 -to led[1]\n# create_clock -name {ck} -period 20.000 [get_ports {clk}]\n',
};
const MOVED = { icebreaker: ['11', '25'], ulx3s: ['B2', 'D1'], tangnano9k: ['10', '13'], 'gatemate-evb': ['IO_EB_B1', 'IO_EB_B3'], 'crosslink-nx-evn': ['E13', 'E17'], 'de10-lite': ['PIN_A8', 'PIN_A10'] };
// the lines that went and those that came
const differ = (a, b) => { const x = a.split('\n'), y = b.split('\n'); return [x.filter(l => !y.includes(l)), y.filter(l => !x.includes(l))]; };
const six = (id, f, text = SIX[id]) => differ(text, edit(boardOf(id), text, f));

test('#10805 a PCF, an LPF, a CST, a CCF, a PDC and a QSF: a pin moved and a clock changed touch their value alone; nothing changed, byte for byte', () => {
  for (const [id, text] of Object.entries(SIX)) {
    const b = boardOf(id), [from, to] = MOVED[id];
    for (const src of [text, text.replace(/\n/g, '\r\n'), text.slice(0, -1)]) {
      assert.equal(edit(b, src), src, id);
      assert.equal(edit(b, src, a => { a['led<0>'].loc = to; }), src.replace(from, () => to), id);
    }
    const [, clock] = six(id, (a, m) => { m.clocks[0].period = 50; });
    assert.deepEqual(clock, [{ icebreaker: 'set_frequency clk 20 # MHz', ulx3s: 'FREQUENCY NET "clk" 20 MHZ;', tangnano9k: '// create_clock -name ck -period 50.000 [get_ports {clk}]',
      'gatemate-evb': '# create_clock -name ck -period 50.000 [get_ports {clk}]', 'crosslink-nx-evn': 'create_clock -name {ck} -period 50 [get_ports clk]', 'de10-lite': '# create_clock -name {ck} -period 50.000 [get_ports {clk}]' }[id]], id);
  }
});

test('#10805 the six formats: a pin taken off takes its statements, not its comment; one given goes after the last pin\'s', () => {
  const off = id => six(id, a => { delete a['led<0>']; }), given = id => six(id, a => { a['led<2>'] = { loc: MOVED[id][1] }; });
  assert.deepEqual(off('icebreaker'), [['set_io -nowarn -pullup no   led[0]   11  # first'], ['# first']]);
  assert.deepEqual(off('ulx3s')[1], ['// first', '# keep']);
  assert.deepEqual(off('tangnano9k')[1], ['// first']);
  assert.deepEqual(off('gatemate-evb')[1], ['# first']);
  // (a line of several pins: the one taken off leaves it)
  assert.deepEqual(off('crosslink-nx-evn')[1], ['# first', 'ldc_set_port -iobuf {IO_TYPE=LVCMOS33 PULLMODE=UP HYSTERESIS=ON} [get_ports {led[1]}]']);
  assert.deepEqual(off('de10-lite')[1], ['# first']);
  assert.deepEqual(given('icebreaker'), [[], ['set_io led[2] 25']]);
  assert.deepEqual(given('ulx3s'), [[], ['LOCATE COMP "led[2]" SITE "D1";']]);
  assert.deepEqual(given('tangnano9k'), [[], ['IO_LOC "led[2]" 13;', 'IO_PORT "led[2]" IO_TYPE=LVCMOS18;']]);   // (its board's standard)
  assert.deepEqual(given('gatemate-evb'), [[], ['NET "led[2]" Loc = "IO_EB_B3";']]);
  assert.deepEqual(given('crosslink-nx-evn'), [[], ['ldc_set_location -site {E17} [get_ports {led[2]}]', 'ldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {led[2]}]']]);
  assert.deepEqual(given('de10-lite'), [[], ['set_location_assignment PIN_A10 -to led[2]']]);   // (its bus's standard, the user's)
});

test('#10805 the six formats: a property is changed in the statement that sets it, and has the last word', () => {
  // (a later bus's drive: the pin's own goes after it, its other settings where they were)
  assert.deepEqual(six('ulx3s', a => { a['led<0>'].drive = '12'; }), [['IOBUF PORT "led[0]" PULLMODE=NONE IO_TYPE=LVCMOS33 DRIVE=4 OPENDRAIN=ON; # keep'],
    ['IOBUF PORT "led[0]" IO_TYPE=LVCMOS33 PULLMODE=NONE OPENDRAIN=ON; # keep', 'IOBUF PORT "led[0]" DRIVE=12;']]);
  assert.deepEqual(six('ulx3s', a => { a['led<0>'].pull = 'up'; })[1], ['IOBUF PORT "led[0]" PULLMODE=UP IO_TYPE=LVCMOS33 DRIVE=4 OPENDRAIN=ON; # keep']);
  // (a QSF's own over its bus's, wherever they are: changed where it is)
  assert.deepEqual(six('de10-lite', a => { a['led<0>'].iostandard = '3.3-V LVCMOS'; })[1], ['set_instance_assignment -name IO_STANDARD "3.3-V LVCMOS" -to led[0]']);
  assert.deepEqual(six('gatemate-evb', a => { a['led<0>'].pull = 'up'; })[1], ['Pin_out "led[0]" Loc = "IO_EB_B1" | PULLUP=true | DRIVE=3 | SLEW=slow; # first']);
  assert.deepEqual(six('icebreaker', a => { a['led<0>'].pull = 'up'; })[1], ['set_io -nowarn -pullup yes led[0] 11  # first']);
  assert.deepEqual(six('crosslink-nx-evn', a => { a['led<0>'].iostandard = 'LVCMOS25'; })[1], ['ldc_set_port -iobuf {IO_TYPE=LVCMOS25 PULLMODE=UP HYSTERESIS=ON} [get_ports {led[0]}]',
    'ldc_set_port -iobuf {IO_TYPE=LVCMOS33 PULLMODE=UP HYSTERESIS=ON} [get_ports {led[1]}]']);
  // (given twice: the last is changed, the first goes)
  assert.deepEqual(six('icebreaker', a => { a['led<0>'].loc = '25'; }, 'set_io led[0] 11 # a\nset_io led[0] 37 # b\n'), [['set_io led[0] 11 # a', 'set_io led[0] 37 # b'], ['# a', 'set_io led[0] 25 # b']]);
  // (a property the format has not is left out, as a bench device's pins may have one; a comment inside a statement written again: refused)
  assert.deepEqual(six('icebreaker', a => { a['led<1>'].iostandard = 'LVCMOS33'; }), [[], []]);
  const inside = 'Pin_out "led[0]" Loc = "IO_EB_B1" # here\n  | DRIVE=3;\n';
  assert.deepEqual(six('gatemate-evb', a => { a['led<0>'].loc = 'IO_EB_B3'; }, inside)[1], ['Pin_out "led[0]" Loc = "IO_EB_B3" # here']);
  assert.throws(() => six('gatemate-evb', a => { a['led<0>'].pull = 'up'; }, inside), /^Error: line 1: a comment is inside this statement: change it in the text$/);
  assert.equal(t('I/O Pin Planning: top.ccf not changed: line 1: a comment is inside this statement: change it in the text'), 'Planeamento de Pinos de E/S: top.ccf não foi alterado: linha 1: há um comentário dentro desta instrução: altere-a no texto');
});

test('a new file is written whole; a bench device\'s pins edited in place; the statements\' places', () => {
  assert.match(writeEdited(BASYS2.device, null, { ports: PORTS, assignments: { clk: { loc: 'B8' } }, clocks: [], header: 'H' }), /^# H\n\nNET "clk" /);
  assert.equal(pinsText({ id: 'f', kind: 'fpga', board: 'basys2' }, UCF, { 'led<0>': 'p7' }), UCF.replace('"M5"', '"P7"'));
  assert.throws(() => pinsText({ id: 'f', kind: 'fpga', board: 'basys2' }, 'NET "clk" LOC = "B8"\nNET "x" LOC = "M5" ;', { clk: 'M6' }), /^Error: line 1: missing ';' after /);
  assert.deepEqual(unitsOf('ucf', '# a\n\nNET "a" LOC = B8 ; NET "b"\n LOC = M5;').map(u => [u.line, u.start, u.end]), [[3, 5, 23], [3, 24, 42]]);
  assert.deepEqual(unitsOf('xdc', '# a \\\n b\nx y; z \\\n w; # c').map(u => [u.line, u.text]), [[3, 'x y'], [3, 'z \\\n w']]);
});
