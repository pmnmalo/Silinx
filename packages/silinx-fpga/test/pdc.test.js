// The Lattice Nexus's constraints, PDC (#9212, src/pdc.js): read as nextpnr-nexus reads them (its nexus/pdc.cc: ldc_set_location,
// ldc_set_port -iobuf, create_clock, ldc_set_sysconfig), written back the same; its errors naming their line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDC, constraintsFormat, readConstraints } from '../src/parts.js';

// lines as Lattice's CrossLink-NX Evaluation Board's PDC writes them (Radiant's syntax, braced names, a comment, ';' ended)
const BOARD = `# the board's clock
ldc_set_location -site {L13} [get_ports clk]
ldc_set_port -iobuf {IO_TYPE=LVCMOS33 PULLMODE=NONE} [get_ports clk];
create_clock -name {clk} -period 83.333 [get_ports clk]
ldc_set_location -site {e17} [get_ports {led[0]}]; ldc_set_port -iobuf {IO_TYPE=LVCMOS33 DRIVE=8 SLEWRATE=slow} [get_ports {led[0]}]
ldc_set_port -iobuf {IO_TYPE=LVCMOS18H PULLMODE=UP HYSTERESIS=ON} [get_ports {sw[0] sw[1]}]
ldc_set_sysconfig {MASTER_SPI_PORT=DISABLE}
`;

test('#9212 PDC.read: a board\'s lines, their pins, standards, pulls, drive and slew; a clock; the sysconfig kept', () => {
  const m = PDC.read(BOARD);
  assert.deepEqual(m.assignments, {
    clk: { loc: 'L13', iostandard: 'LVCMOS33', pull: null },
    'led[0]': { loc: 'E17', iostandard: 'LVCMOS33', drive: '8', slew: 'SLOW' },
    'sw[0]': { iostandard: 'LVCMOS18H', pull: 'up', pdc: { HYSTERESIS: 'ON' } },
    'sw[1]': { iostandard: 'LVCMOS18H', pull: 'up', pdc: { HYSTERESIS: 'ON' } },
  });
  assert.deepEqual(m.clocks, [{ net: 'clk', period: 83.333, name: 'clk' }]);
  assert.deepEqual(m.other, ['ldc_set_sysconfig {MASTER_SPI_PORT=DISABLE}']);
  assert.deepEqual(m.netStatements.map(s => [s.net, s.line]), [['clk', 2], ['clk', 3], ['led[0]', 5], ['led[0]', 5], ['sw[0]', 6], ['sw[1]', 6]]);
  assert.equal(PDC.id, 'pdc');
  assert.deepEqual([constraintsFormat('pdc').ext, constraintsFormat('pdc').pinCommand], ['.pdc', 'ldc_set_location']);
  const r = readConstraints(PDC, BOARD, 'board.pdc');
  assert.deepEqual([r.format, r.name, r.assignments], ['pdc', 'board.pdc', m.assignments]);
});

test('#9212 PDC.write: what it reads, again (read(write(m)) is m); an empty model, an empty file', () => {
  const m = PDC.read(BOARD);
  const text = PDC.write(m);
  assert.equal(text, `ldc_set_sysconfig {MASTER_SPI_PORT=DISABLE}
ldc_set_location -site {L13} [get_ports {clk}]
ldc_set_port -iobuf {IO_TYPE=LVCMOS33 PULLMODE=NONE} [get_ports {clk}]
ldc_set_location -site {E17} [get_ports {led[0]}]
ldc_set_port -iobuf {IO_TYPE=LVCMOS33 DRIVE=8 SLEWRATE=SLOW} [get_ports {led[0]}]
ldc_set_port -iobuf {IO_TYPE=LVCMOS18H PULLMODE=UP HYSTERESIS=ON} [get_ports {sw[0]}]
ldc_set_port -iobuf {IO_TYPE=LVCMOS18H PULLMODE=UP HYSTERESIS=ON} [get_ports {sw[1]}]
create_clock -name {clk} -period 83.333 [get_ports {clk}]
`);
  const back = PDC.read(text);
  assert.deepEqual([back.assignments, back.clocks, back.other], [m.assignments, m.clocks, m.other]);
  assert.equal(PDC.write({}), '');
  assert.deepEqual(PDC.read('# nothing\n\n').assignments, {});
});

test('#9212 PDC.read: the commands nextpnr-nexus does not apply, and the malformed ones, each named with its line', () => {
  const err = (text, re) => assert.throws(() => PDC.read(text), re);
  err('ldc_set_location -site {A1} [get_ports a]\nset_false_path -from [get_ports a]', /^Error: line 2: set_false_path: not a PDC command nextpnr-nexus applies \(ldc_set_location, ldc_set_port, create_clock, ldc_set_sysconfig\)$/);
  err('ldc_set_location [get_ports a]', /^Error: line 1: ldc_set_location needs -site \{<pin>\} and \[get_ports \{<port>\}\]$/);
  err('ldc_set_location -site {A1} [get_cells a]', /line 1: ldc_set_location needs/);
  err('ldc_set_port -iobuf {IO_TYPE} [get_ports a]', /^Error: line 1: ldc_set_port: IO_TYPE is not KEY=VALUE$/);
  err('ldc_set_port -iobuf {PULLMODE=WEAK} [get_ports a]', /PULLMODE=WEAK: UP, DOWN, NONE or KEEPER/);
  err('ldc_set_port -iobuf {SLEWRATE=TURBO} [get_ports a]', /SLEWRATE=TURBO: SLOW, MED or FAST/);
  err('create_clock -period 10', /create_clock needs \[get_ports/);
  err('create_clock -name c [get_ports a]', /create_clock needs -period/);
  err('create_clock -period 10 -waveform {0 5} [get_ports a]', /create_clock: -waveform is not one of its arguments/);
});
