// The names of a constraints file that are not ports' (#11603): an instance's and an internal net's, the hierarchy written u1/x (ISE's), u1.x or
// as the netlist has it. On a netlist made here, then through whole flows: a DCM's site, a register in its pad and a PERIOD on the Spartan-3E,
// the clocks of the iCE40's PCF and the ECP5's LPF; the exact warnings, or none.
// Copyright 2026 Pedro Maló
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { loadDeviceCache, nextpnrEcp5Node, nextpnrIce40Node, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { nextpnrNode } from '../packages/silinx-fpga/src/nextpnr-node.js';
import { UCF, readConstraints } from '../packages/silinx-fpga/src/constraints.js';
import { PCF } from '../packages/silinx-fpga/src/pcf.js';
import { LPF } from '../packages/silinx-fpga/src/lpf.js';
import { withNetlistNames } from '../packages/silinx-fpga/src/constraint-paths.js';

const NL = {
  ports: [{ name: 'clk', bits: [{ net: 2, name: 'clk' }] }, { name: 'q', bits: [{ net: 3, name: 'q<0>' }, { net: 4, name: 'q<1>' }] }],
  nets: [{ name: '<const0>', const: 0 }, { name: '<const1>', const: 1 }, { name: 'clk' }, { name: 'q<0>' }, { name: 'q<1>' }, { name: 'u1.div<2>' }, { name: 'u1.c' }, { name: 'a.b' }, { name: 'a_b' }, { name: null }],
  cells: ['u1_dcm', 'u1_f', 'u2_f', 'top_f', 'Top_F', 'g[0]_u_g', '$auto$1'].map(name => ({ name })),
};
const names = (format, text, name) => withNetlistNames(readConstraints(format, text, name), NL);

test('#11603 an INST by any spelling of its path is the netlist\'s instance; a wildcard\'s, each one', () => {
  for (const [st, want] of [
    ['INST "u1/dcm" LOC = "DCM_X0Y0"', ['INST "u1_dcm" LOC = "DCM_X0Y0"']],
    ['INST "u1.dcm" LOC = DCM_X0Y0', ['INST "u1_dcm" LOC = DCM_X0Y0']],
    ['INST u1_dcm LOC = "DCM_X0Y0"', ['INST u1_dcm LOC = "DCM_X0Y0"']],
    ['INST "U1/F" IOB = TRUE', ['INST "u1_f" IOB = TRUE']],
    ['INST "u?/f" IOB = "FALSE"', ['INST "u1_f" IOB = "FALSE"', 'INST "u2_f" IOB = "FALSE"']],
    ['INST "g[0].u_g" IOB = TRUE', ['INST "g[0]_u_g" IOB = TRUE']],   // (a generate's, as ISE has it: the label and a dot)
    ['INST "top_f" IOB = TRUE', ['INST "top_f" IOB = TRUE']],   // (written so: not the other of another case)
    // (not the instance's: a pad's settings, a pin, a NET)
    ['INST "u9/x" DRIVE = 8', ['INST "u9/x" DRIVE = 8']],
    ['INST "u9/x" LOC = "M11"', ['INST "u9/x" LOC = "M11"']],
    ['INST "u9/x" LOC = P38', ['INST "u9/x" LOC = P38']],
    ['NET "q<0>" IOB = TRUE', ['NET "q<0>" IOB = TRUE']],
    ['INST "*" IOB = TRUE', ['INST "*" IOB = TRUE']],
  ]) {
    const { model, warnings } = names(UCF, `${st};\n`);
    assert.deepEqual([model.other, warnings], [want, []], st);
  }
});

test('#11603 an INST that names no instance, or two with no wildcard, is said and left as written', () => {
  const st = ['INST "u9/dcm" LOC = "DCM_X0Y0"', 'INST "TOP/f" IOB = TRUE', 'INST "x*" IOB = TRUE'];
  const { model, warnings } = names(UCF, `${st.join(';\n')};\n`, 'top.ucf');
  assert.deepEqual(model.other, st);
  assert.deepEqual(warnings, [
    'top.ucf: "INST "u9/dcm" LOC = "DCM_X0Y0"" is not applied: the netlist has no instance or register named u9/dcm.',
    'top.ucf: "INST "TOP/f" IOB = TRUE" is not applied: 2 instances or registers of the netlist have that name.',
    'top.ucf: "INST "x*" IOB = TRUE" is not applied: the netlist has no instance or register named x*.']);
});

// Yosys's netlist of registers that processes make: s and cnt(3 downto 0), one of an instance (two names of its net), a port's, a bus of one bit, a latch, a clock past its global buffer
const REGS = JSON.stringify({ modules: { top: { attributes: { top: '1' },
  cells: { $s: 10, $c0: 11, $c3: 14, $u: 15, $q: 16, $o: 17, $l: 18, $k: 20, u_ff: 19, $g: 21 }, netnames: { s: [10], cnt: [11, 12, 13, 14], 'u1.s': [15], n: [15], $iopadmap$q: [90, 16], one: [17], 'u.x': [18], $hidden: [10], named: [19], div: [21] } } } }, (k, v) => {
  if (k === 'cells') return Object.fromEntries(Object.entries(v).map(([n, q]) => [n, n === '$g' ? { type: 'BUFG', connections: { I: [20], O: [q] } } : { type: n === '$l' ? 'LD' : 'FDRE', connections: { Q: [q] } }]));
  if (k === 'netnames') return Object.fromEntries(Object.entries(v).map(([n, bits]) => [n, { hide_name: n.startsWith('$') ? 1 : 0, bits, attributes: n === 'one' ? { single_bit_vector: '1' } : {} }]));
  return v;
});

test('#11603 an inferred register is the instance of its signal\'s name, as in ISE: s, u1/s, cnt_3; a wildcard\'s, instances and registers', () => {
  const of = st => { const { model, warnings } = withNetlistNames(readConstraints(UCF, `INST "${st}" IOB = TRUE;`, 'top.ucf'), NL, REGS); return [model.other.map(o => /"(.*)"/.exec(o)[1]), warnings.length]; };
  for (const [st, want] of [['s', ['$s']], ['S', ['$s']], ['cnt_3', ['$c3']], ['cnt_0', ['$c0']], ['u1/s', ['$u']], ['u1.s', ['$u']], ['n', ['$u']], ['q_1', ['$q']], ['one_0', ['$o']], ['one', ['$o']], ['div', ['$k']], ['u/x', ['$l']],
    // (the wildcards, a bracket as text: not a class of characters)
    ['cnt_*', ['$c0', '$c3']], ['u1/*', ['u1_dcm', 'u1_f', '$u']], ['g[*].u_g', ['g[0]_u_g']], ['g[?].u_g', ['g[0]_u_g']], ['g[0].u_*', ['g[0]_u_g']], ['u_*', ['u_*']],
  ]) assert.deepEqual(of(st), [want, st === 'u_*' ? 1 : 0], st);
  // (not there: a vector whole, a bit the synthesis took out, a hidden net, a bracket's class)
  for (const st of ['cnt', 'cnt_2', 'hidden', 'g[01].u_g', 'named']) assert.deepEqual(of(st), [[st], 1], st);
});

test('#11603 a clock\'s internal net by its path; a port, one not found or two of a name as written', () => {
  const clock = n => `NET "${n}" TNM_NET = "g";\nTIMESPEC "TS_g" = PERIOD "g" 40 ns;\n`;
  for (const [n, want] of [['u1/c', 'u1.c'], ['u1.c', 'u1.c'], ['U1_C', 'u1.c'], ['u1/div<2>', 'u1.div<2>'], ['clk', 'clk'], ['CLK', 'CLK'], ['u9/c', 'u9/c'], ['A/B', 'A/B'], ['a.b', 'a.b']]) {
    const { model, warnings } = names(UCF, clock(n));
    assert.deepEqual([model.clocks.map(c => [c.net, c.period]), warnings], [[[want, 40]], []], n);
    // (read again knowing the top's ports: the same names)
    assert.deepEqual(model.forPorts([{ name: 'clk' }, { name: 'q' }]).clocks, model.clocks, n);
  }
  assert.deepEqual(names(PCF, 'set_frequency u1/div[2] 25\n').model.clocks.map(c => c.net), ['u1.div[2]']);
  assert.deepEqual(names(LPF, 'FREQUENCY NET "u1/c" 25 MHZ;\n').model.clocks.map(c => c.net), ['u1.c']);
  assert.deepEqual(withNetlistNames(null, NL), { model: null, warnings: [] });
  const xdc = { format: 'xdc', clocks: [{ net: 'u1/c' }], other: [] };
  assert.equal(withNetlistNames(xdc, NL).model, xdc);
});

const SUB = `library ieee; use ieee.std_logic_1164.all; library unisim; use unisim.vcomponents.all;
entity sub is port (clk, d : in std_logic; q : out std_logic); end;
architecture a of sub is signal clk2, s, t, r, c0, c0b, clki : std_logic := '0'; begin
  u_ib : IBUFG port map (I => clk, O => c0);
  u_dcm : DCM_SP port map (CLKIN => c0, CLKFB => clki, RST => '0', DSSEN => '0', PSCLK => '0', PSEN => '0', PSINCDEC => '0', CLK0 => c0b);
  u_g : BUFG port map (I => c0b, O => clki);
  process (clki) begin if rising_edge(clki) then clk2 <= not clk2; end if; end process;
  process (clk2) begin if rising_edge(clk2) then s <= d; t <= s; end if; end process;
  u_f : FD port map (C => clki, D => t, Q => r);
  q <= r;
end;
`;
const DIVIDED = `library ieee; use ieee.std_logic_1164.all;
entity sub is port (clk, d : in std_logic; q : out std_logic); end;
architecture a of sub is signal clk2, s, t : std_logic := '0'; begin
  process (clk) begin if rising_edge(clk) then clk2 <= not clk2; end if; end process;
  process (clk2) begin if rising_edge(clk2) then s <= d; t <= s; end if; end process;
  q <= t;
end;
`;
const TOP = `library ieee; use ieee.std_logic_1164.all;
entity top is port (clk, d : in std_logic; q : out std_logic); end;
architecture a of top is begin u1 : entity work.sub port map (clk => clk, d => d, q => q); end;
`;
/** A whole flow: { warnings, timing: the report's lines of clk2, files }. */
async function flow(spec, text, ucf, ext, nextpnr, more = {}, top = TOP) {
  const files = {}, log = [];
  const r = await runOpenFlow({ top: 'top', steps: ['synth', 'translate', 'map', 'par', 'trce'], ...spec }, { log: l => log.push(l), sources: () => [{ path: 'top.vhd', lang: 'vhdl', text: text + top }], ucf, ucfName: `top.${ext}`,
    yosys: yosysNode, nextpnr, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {}, ...more });
  assert.ok(r.ok, `${r.error}\n${log.join('\n')}`);
  return { r, log, files, warnings: log.filter(l => /^WARNING/.test(l)) };
}

const PINS = 'NET "clk" LOC = "B8" ;\nNET "d" LOC = "P11" ;\nNET "q" LOC = "M5" ;\n';
const B8 = 'WARNING:nextpnr - DCM u1_u_dcm: its CLKIN comes from the pad B8 through general routing: only M6, N6, P6, P7 reach its CLKIN on a dedicated path.';
for (const sep of ['/', '.', '_']) {
  test(`#11603 the Spartan-3E's whole flow with u1${sep}x: the DCM at its site, the register in its pad, the PERIOD met`, { timeout: 300000 }, async () => {
    const device = loadDeviceCache('xc3s100ecp132-4'), ucf = `${PINS}INST "u1${sep}u_dcm" LOC = "DCM_X0Y0" ;\nINST "u1${sep}u_f" IOB = TRUE ;\n`
      + `NET "u1${sep}clk2" TNM_NET = "g" ;\nTIMESPEC "TS_g" = PERIOD "g" 40 ns HIGH 50% ;\n`;
    const { files, warnings } = await flow({ family: 'spartan3e', part: 'xc3s100ecp132-4', device: 'xc3s100e', pkg: 'cp132', seed: 1, engine: 'nextpnr' }, SUB, ucf, 'ucf', { spartan3e: nextpnrNode() }, { device: () => device });
    assert.deepEqual(warnings, [B8]);
    const xdl = files[Object.keys(files).find(n => /routed\.xdl$/.test(n))];
    assert.match(xdl, /^inst "u1_u_dcm" "DCM",placed \S+ DCM_X0Y0 /m);
    assert.match(xdl.split(/^(?=inst )/m).find(i => i.startsWith('inst "q" ')), /u1_u_f:#FF/);
    assert.match(files['open/timing.txt'], /PERIOD 40 ns on u1\.clk2: met/);
  });
}

test('#11603 the Spartan-3E\'s whole flow with a name that is no instance: said, and nothing else changed', { timeout: 300000 }, async () => {
  const device = loadDeviceCache('xc3s100ecp132-4');
  const { files, warnings } = await flow({ family: 'spartan3e', part: 'xc3s100ecp132-4', device: 'xc3s100e', pkg: 'cp132', seed: 1, engine: 'nextpnr' }, DIVIDED, `${PINS}INST "u1/u_f" IOB = TRUE ;\n`, 'ucf', { spartan3e: nextpnrNode() }, { device: () => device });
  assert.deepEqual(warnings, ['WARNING:Translate - top.ucf: "INST "u1/u_f" IOB = TRUE" is not applied: the netlist has no instance or register named u1/u_f.']);
  assert.ok(files['open/timing.txt']);
});

test('#11603 the Spartan-3E\'s whole flow with registers that processes make, INST "u1/t" and "cnt_1" IOB = TRUE: in their pads, the others not', { timeout: 300000 }, async () => {
  const device = loadDeviceCache('xc3s100ecp132-4'), text = `${DIVIDED}library ieee; use ieee.std_logic_1164.all;
entity top is port (clk, d : in std_logic; q : out std_logic; led : out std_logic_vector(1 downto 0)); end;
architecture a of top is signal cnt : std_logic_vector(1 downto 0) := "00"; begin
  u1 : entity work.sub port map (clk => clk, d => d, q => q);
  process (clk) begin if rising_edge(clk) then cnt <= cnt(0) & d; end if; end process;
  led <= cnt;
end;
`;
  const built = async ucf => {
    const { files, warnings } = await flow({ family: 'spartan3e', part: 'xc3s100ecp132-4', device: 'xc3s100e', pkg: 'cp132', seed: 1, engine: 'nextpnr' }, text, PINS + ucf, 'ucf', { spartan3e: nextpnrNode() }, { device: () => device }, '');
    const insts = files[Object.keys(files).find(n => /routed\.xdl$/.test(n))].split(/^(?=inst )/m);
    return [['q', 'led<0>', 'led<1>'].filter(p => /OFF1:[^:\s]+:#FF/.test(insts.find(i => i.startsWith(`inst "${p}" `)))), warnings];
  };
  const LED = 'NET "led<0>" LOC = "M11" ;\nNET "led<1>" LOC = "P7" ;\n';
  assert.deepEqual(await built(LED), [[], []]);
  assert.deepEqual(await built(`${LED}INST "u1/t" IOB = TRUE ;\nINST "cnt_1" IOB = TRUE ;\n`), [['q', 'led<1>'], []]);
});

for (const [spec, ext, nextpnr, pins, one] of [
  [{ family: 'ice40', device: 'ice40up5k', pkg: 'sg48' }, 'pcf', () => ({ ice40: nextpnrIce40Node() }), 'set_io clk 35\nset_io d 10\nset_io q 11\nset_frequency clk 50\n', n => `set_frequency ${n} 33\n`],
  [{ family: 'ecp5', device: 'lfe5u-25f', pkg: 'cabga381', speed: '-6' }, 'lpf', () => ({ ecp5: nextpnrEcp5Node() }),
    'LOCATE COMP "clk" SITE "G2";\nLOCATE COMP "d" SITE "C1";\nLOCATE COMP "q" SITE "B2";\nFREQUENCY PORT "clk" 50 MHZ;\n', n => `FREQUENCY NET "${n}" 33 MHZ;\n`],
]) {
  test(`#11603 the ${spec.family}'s whole flow: the frequency of u1/clk2 is its clock's; of a net that is not there, nextpnr says it`, { timeout: 300000 }, async () => {
    const run = n => flow({ ...spec, steps: ['synth', 'translate', 'par', 'trce'] }, DIVIDED, pins + one(n), ext, nextpnr());
    const x = await run('u1/clk2');
    assert.deepEqual(x.warnings, []);
    assert.match(x.log.find(l => /^Clock u1\.clk2:/.test(l)), /\(met, 33 MHz asked\)/);
    assert.deepEqual((await run('u9/clk2')).warnings, ["WARNING:Place - net 'u9/clk2' does not exist in design, ignoring clock constraint"]);
  });
}
