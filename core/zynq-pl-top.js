// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq node's PL top (#4688, part 2): Silinx writes it, as Vivado's processing_system7 wrapper and a block design would,
// with no block design. It holds:
//   - the PS7, the processing system's hard block (its fixed IO, the MIO and the DDR's, brought out to top-level ports
//     through BIBUFs, as the PS's pins are; FCLK_CLK0 through a BUFG, FCLK_RESET0_N the PL's reset);
//   - its M_AXI_GP0 (AXI3, 32 bits) bridged to AXI4-Lite: the PS's word accesses are single beats; a write's and a read's
//     ID kept and given back with its response, RLAST always high; the address's low 12 bits the slave's;
//   - the register map's AXI4-Lite slave (core/regmap-axi.js), clocked by FCLK_CLK0;
//   - the student's module: its ports named as the map's registers wired to them (an rw or wo register, or a strobe
//     <name>_wr, to an input of the same width; an ro register from an output), a port `clk` not on a board's pin given
//     FCLK_CLK0, every other port a port of the top (the board's pins);
//   - the PS's GPIO over EMIO (#9245; `emio`): lines of its banks 2 (EMIO 0-31) and 3 (32-63), each a port of the top,
//     emio_<line>, on a board's pin: an output EMIOGPIOO's bit, an input EMIOGPIOI's (the lines with no input low), a pin
//     both ways driven while EMIOGPIOTN's bit is high (UG585, EMIO Signals: DIRM & OEN) and read back.
//   - a function of the PS's program in the PL (#9246; `fn`): the module Silinx HLS makes of it, its registers (s_axilite) a
//     second AXI4-Lite slave in a window of its own (core/zynq-pl-slaves.js); alone on M_AXI_GP0 when there is no map.
// The map, the function and the EMIO lines may each be missing, not all: with neither a map nor a function, M_AXI_GP0 is not used.
// The module may be missing too (#9657; `module` { name: the device's, ports: [], none: true }): a program on its board's pins over EMIO.
// The PS7's port names are UG585's and Vivado's unisim PS7's (MAXIGP0*, FCLKCLK, FCLKRESETN, MIO, DDR*, PSCLK, PSPORB,
// PSSRSTB). The top is built by Vivado (the PS7 a hard block); the PS is set up by Silinx's ps7_init over JTAG
// (core/zynq-ps7.js, its post-configuration once the PL is configured). Isomorphic ES module, no DOM.
//
//   const { code, file, top, errors } = zynqPlTop({ module: { name, ports: [{ name, dir, width }] }, map, pins, emio: [{ line, dir }], fn: { name, aw, base }, lang });

import { PS7_PORTS } from './unisim-ps7-ports.js';
import { fnErrors, fnVerilog, fnVhdl, splitNets, splitVerilog, splitVhdl, windowHex } from './zynq-pl-slaves.js';

// the PS7's fixed IO: [the top's port, the PS7's port, width]
const FIXED = [['FIXED_IO_mio', 'MIO', 54], ['FIXED_IO_ps_clk', 'PSCLK', 1], ['FIXED_IO_ps_porb', 'PSPORB', 1], ['FIXED_IO_ps_srstb', 'PSSRSTB', 1],
  ['DDR_addr', 'DDRA', 15], ['DDR_ba', 'DDRBA', 3], ['DDR_cas_n', 'DDRCASB', 1], ['DDR_cke', 'DDRCKE', 1], ['DDR_ck_n', 'DDRCKN', 1], ['DDR_ck_p', 'DDRCKP', 1],
  ['DDR_cs_n', 'DDRCSB', 1], ['DDR_dm', 'DDRDM', 4], ['DDR_dq', 'DDRDQ', 32], ['DDR_dqs_n', 'DDRDQSN', 4], ['DDR_dqs_p', 'DDRDQSP', 4], ['DDR_reset_n', 'DDRDRSTB', 1],
  ['DDR_odt', 'DDRODT', 1], ['DDR_ras_n', 'DDRRASB', 1], ['DDR_vrn', 'DDRVRN', 1], ['DDR_vrp', 'DDRVRP', 1], ['DDR_we_n', 'DDRWEB', 1]];
// M_AXI_GP0's signals the bridge uses: [its name, the PS7's direction (out: the PS drives it), width]
export const GP0 = [['ARADDR', 'out', 32], ['ARID', 'out', 12], ['ARVALID', 'out', 1], ['AWADDR', 'out', 32], ['AWID', 'out', 12], ['AWVALID', 'out', 1],
  ['BREADY', 'out', 1], ['RREADY', 'out', 1], ['WDATA', 'out', 32], ['WSTRB', 'out', 4], ['WVALID', 'out', 1],
  ['ACLK', 'in', 1], ['ARREADY', 'in', 1], ['AWREADY', 'in', 1], ['BID', 'in', 12], ['BRESP', 'in', 2], ['BVALID', 'in', 1],
  ['RDATA', 'in', 32], ['RID', 'in', 12], ['RLAST', 'in', 1], ['RRESP', 'in', 2], ['RVALID', 'in', 1], ['WREADY', 'in', 1]];
const gp = (s) => `gp0_${s.toLowerCase()}`;

// the PS7's ports the Verilog top does not use (#6044): every one connected all the same, as Vivado's processing_system7
// wrapper does (Vivado warns of a UNISIM instance's port left out, Synth 8-7071 and 8-7023; the VHDL top's component
// declares only those it uses): an input tied low, an output or an inout on a wire of its own that goes nowhere
function unusedPs7(own, fixedIo) {
  const used = new Set([...own.map(([n]) => n), ...(fixedIo ? FIXED.map(([, ps]) => ps) : [])]);
  return PS7_PORTS.filter(([n]) => !used.has(n));
}
// the PS7's ports the top uses (its fixed IO apart): [its port, its direction, width, the top's net]
const ownPs7 = (bus, w, E) => [...(bus || w.fclk ? [['FCLKCLK', 'out', 4, 'fclk_clk']] : []), ...(bus ? [['FCLKRESETN', 'out', 4, 'fclk_resetn']] : []),
  ...(bus ? GP0.map(([s, d, wd]) => [`MAXIGP0${s}`, d, wd, gp(s)]) : []), ...(E.some((e) => e.dir !== 'out') ? [['EMIOGPIOI', 'in', 64, 'ps_emio_i']] : []),
  ...(E.some((e) => e.dir !== 'in') ? [['EMIOGPIOO', 'out', 64, 'ps_emio_o']] : []), ...(E.some((e) => e.dir === 'inout') ? [['EMIOGPIOTN', 'out', 64, 'ps_emio_tn']] : []),
  ...(w.irq ? [['IRQF2P', 'in', 20, 'ps_irqf2p']] : [])];

/** A line of the PS's GPIO over EMIO's port of the top. */
const emioPort = (line) => `emio_${line}`;
/** Why the EMIO lines `emio` ([{ line, dir }]) cannot be the top's of `module`, each a sentence. */
function emioErrors(emio, module) {
  const errors = [], seen = new Set();
  for (const { line, dir } of emio) {
    if (!Number.isInteger(line) || line < 0 || line > 63) { errors.push(`the PS's EMIO line ${line} is not one of its GPIO's 0 to 63`); continue; }
    if (seen.has(line)) errors.push(`the PS's EMIO line ${line} is given twice`);
    seen.add(line);
    if (!['in', 'out', 'inout'].includes(dir)) errors.push(`the PS's EMIO line ${line} has no direction (in, out or inout): ${dir}`);
    const p = module.ports.find((x) => x.name.toLowerCase() === emioPort(line));
    if (p) errors.push(`${module.name}'s port ${p.name} has the name of the PS's EMIO line ${line} in the PL's top`);
  }
  return errors;
}
const tieLow = (wd) => (wd === 1 ? '1\'b0' : `{${wd}{1'b0}}`);
const nc = (n) => `ps7_nc_${n.toLowerCase()}`;

/**
 * How the module's ports meet the map's registers: { slave: [[the slave's port, the module's port]], fclk (the module's
 * clk to FCLK_CLK0), irq (the module's port to IRQ_F2P[0], the map's `irq`, #4692, or null), board: [the module's ports to the top], errors }.
 */
export function plTopWiring(module, map, pins = {}) {
  const errors = [], slave = [], used = new Set();
  const port = (n) => module.ports.find((p) => p.name.toLowerCase() === n.toLowerCase());
  const registers = map?.registers ?? [];   // (no map: the PS's EMIO lines alone, #9245)
  const want = [...registers.map((r) => [r.name, r.access === 'ro' ? 'out' : 'in', r.width, r.name]),
    ...registers.filter((r) => r.strobe && r.access !== 'ro').map((r) => [`${r.name}_wr`, 'in', 1, `${r.name}'s strobe`])];
  for (const [name, dir, width, what] of want) {
    const p = port(name);
    if (!p) { errors.push(`the module ${module.name} has no port ${name} for the register map ${map.name}'s ${what}`); continue; }
    if (p.dir !== dir) { errors.push(`${module.name}'s ${p.name} is an ${p.dir === 'in' ? 'input' : 'output'}: the register map ${map.name}'s ${what} is ${dir === 'in' ? 'written by the PS, an input of the module' : 'read by the PS, an output of the module'}`); continue; }
    if ((p.width ?? 1) !== width) { errors.push(`${module.name}'s ${p.name} is ${p.width ?? 1} bit(s), the register map ${map.name}'s ${what} ${width}`); continue; }
    slave.push([name, p.name]); used.add(p.name);
  }
  let irq = null;
  if (map?.irq) {
    const p = port(map.irq), what = `the register map ${map.name}'s interrupt`;
    if (!p) errors.push(`the module ${module.name} has no port ${map.irq} for ${what}`);
    else if (p.dir !== 'out' || (p.width ?? 1) !== 1) errors.push(`${module.name}'s ${p.name} is not an output of 1 bit: ${what}`);
    else { irq = p.name; used.add(p.name); }
  }
  const clk = port('clk');
  const fclk = clk && clk.dir === 'in' && (clk.width ?? 1) === 1 && !Object.keys(pins).some((k) => k.toLowerCase() === 'clk') ? clk.name : null;
  if (fclk) used.add(fclk);
  return { slave, fclk, irq, board: module.ports.filter((p) => !used.has(p.name)), errors };
}

// what the top holds, for its header; its M_AXI_GP0's bridge and slave only with a map
const holds = (map, E, fn) => [map ? `its M_AXI_GP0 bridged to the register\n@ map ${map.name}'s AXI4-Lite slave${map.irq ? `, its interrupt ${map.irq} on IRQ_F2P[0]` : ''}` : null,
  fn ? `${map ? '' : 'its M_AXI_GP0 bridged to '}the registers of its program's\n@ function ${fn.name} (Silinx HLS), at ${windowHex(fn)}` : null, E.length ? `its GPIO's EMIO line${E.length > 1 ? 's' : ''} ${E.map((e) => e.line).join(', ')}` : null].filter(Boolean).join(', ');
// its header: whose top it is, what it holds, what to edit
const edits = (module, map, fn) => (module.none ? `${fn ? `${fn.name}'s C and ` : ''}the device's EMIO lines` : `${map ? 'the map and ' : ''}${fn ? `${fn.name}'s C and ` : ''}the module`);
const header = (top, module, map, E, fn, c) => `${c} ${top}: the Zynq PL's top of ${module.none ? `the device ${module.name}, with no module of its own` : module.name}, written by Silinx (#4688): the PS7${module.none ? ' and' : ','} ${holds(map, E, fn).replaceAll('@', c)}${module.none ? '' : ', and the module'}. Generated (edit ${edits(module, map, fn)}, not this file).`;
const vRange = (w) => (w === 1 ? '' : `[${w - 1}:0]`);

function verilog(top, module, map, w, E, fixedIo, fn) {
  const bus = map || fn, split = map && fn, net = split ? 'gp0_map' : 'gp0';   // (the map's slave's own handshakes beside the function's)
  const FX = fixedIo ? FIXED : [], own = ownPs7(bus, w, E), rest = unusedPs7(own, fixedIo), clocked = own.some(([n]) => n === 'FCLKCLK');
  const L = [header(top, module, map, E, fn, '//'), `module ${top} (`];
  const ports = [...FX.map(([n, , wd]) => `    inout  wire ${vRange(wd).padEnd(7)}${n}`), ...w.board.map((p) => `    ${p.dir === 'in' ? 'input ' : p.dir === 'out' ? 'output' : 'inout '} wire ${vRange(p.width ?? 1).padEnd(7)}${p.name}`),
    ...E.map((e) => `    ${e.dir === 'in' ? 'input ' : e.dir === 'out' ? 'output' : 'inout '} wire ${' '.repeat(7)}${emioPort(e.line)}`)];
  L.push(ports.join(',\n'), ');');
  L.push(...FX.map(([, ps, wd]) => `    wire ${vRange(wd).padEnd(7)}ps_${ps.toLowerCase()};`),
    ...(bus ? ['    wire [3:0]  fclk_clk, fclk_resetn;'] : clocked ? ['    wire [3:0]  fclk_clk;'] : []), ...(clocked ? ['    wire        fclk;'] : []),
    ...own.filter(([n]) => !/^FCLK/.test(n)).map(([, , wd, wire]) => `    wire ${vRange(wd).padEnd(7)}${wire};`),
    ...(bus ? ['    reg  [11:0] gp0_awid_q = 12\'d0, gp0_arid_q = 12\'d0;'] : []), ...(split ? splitNets(false) : []), '',
    `    // the PS7: ${fixedIo ? 'its fixed IO through BIBUFs' : 'its fixed IO the PS\'s own pins (none in this flow)'}${clocked ? ', FCLK_CLK0 through a BUFG' : ''}`,
    `    // (its ${rest.length} ports this top does not use: the inputs tied low, the outputs and inouts on wires of their own)`,
    ...rest.filter(([, d]) => d !== 'in').map(([n, , wd]) => `    wire ${vRange(wd).padEnd(7)}${nc(n)};`),
    '    PS7 ps7_i (', [...FX.map(([, ps]) => `        .${ps}(ps_${ps.toLowerCase()})`), ...own.map(([n, , , net]) => `        .${n}(${net})`), ...rest.map(([n, d, wd]) => `        .${n}(${d === 'in' ? tieLow(wd) : nc(n)})`)].join(',\n'), '    );');
  for (const [n, ps, wd] of FX) {
    if (wd === 1) L.push(`    BIBUF bibuf_${ps.toLowerCase()} (.IO(ps_${ps.toLowerCase()}), .PAD(${n}));`);
    else L.push(`    genvar g_${ps.toLowerCase()};`, `    generate for (g_${ps.toLowerCase()} = 0; g_${ps.toLowerCase()} < ${wd}; g_${ps.toLowerCase()} = g_${ps.toLowerCase()} + 1) begin : bibuf_${ps.toLowerCase()}`,
      `        BIBUF b (.IO(ps_${ps.toLowerCase()}[g_${ps.toLowerCase()}]), .PAD(${n}[g_${ps.toLowerCase()}]));`, '    end endgenerate');
  }
  if (clocked) L.push('    BUFG bufg_fclk0 (.I(fclk_clk[0]), .O(fclk));');
  if (bus) L.push('    assign gp0_aclk = fclk;', '',
    '    // M_AXI_GP0 (AXI3) to AXI4-Lite: single beats, each ID given back with its response, RLAST high',
    '    always @(posedge fclk) begin', '        if (gp0_awvalid && gp0_awready) gp0_awid_q <= gp0_awid;', '        if (gp0_arvalid && gp0_arready) gp0_arid_q <= gp0_arid;', '    end',
    '    assign gp0_bid = gp0_awid_q;', '    assign gp0_rid = gp0_arid_q;', '    assign gp0_rlast = 1\'b1;', '');
  if (split) L.push(...splitVerilog(fn));
  if (map) L.push(`    ${map.name} regs (`, ['        .s_axi_aclk(fclk)', '        .s_axi_aresetn(fclk_resetn[0])', '        .s_axi_awaddr(gp0_awaddr[11:0])', `        .s_axi_awvalid(${net}_awvalid)`,
      `        .s_axi_awready(${net}_awready)`, '        .s_axi_wdata(gp0_wdata)', '        .s_axi_wstrb(gp0_wstrb)', `        .s_axi_wvalid(${net}_wvalid)`, `        .s_axi_wready(${net}_wready)`,
      `        .s_axi_bresp(${net}_bresp)`, `        .s_axi_bvalid(${net}_bvalid)`, `        .s_axi_bready(${net}_bready)`, '        .s_axi_araddr(gp0_araddr[11:0])', `        .s_axi_arvalid(${net}_arvalid)`,
      `        .s_axi_arready(${net}_arready)`, `        .s_axi_rdata(${net}_rdata)`, `        .s_axi_rresp(${net}_rresp)`, `        .s_axi_rvalid(${net}_rvalid)`, `        .s_axi_rready(${net}_rready)`,
      ...w.slave.map(([s, m]) => `        .${s}(r_${m})`)].join(',\n'), '    );');
  if (fn) L.push(...fnVerilog(fn, split ? 'gp0_fn' : 'gp0'));
  if (E.length) L.push('    // the PS\'s GPIO over EMIO: an output its data, a pin both ways driven while its enable (DIRM and OEN) is high',
    ...E.filter((e) => e.dir !== 'in').map((e) => `    assign ${emioPort(e.line)} = ${e.dir === 'out' ? `ps_emio_o[${e.line}]` : `ps_emio_tn[${e.line}] ? ps_emio_o[${e.line}] : 1'bz`};`));
  if (E.some((e) => e.dir !== 'out')) {
    // (the 64 lines, 63 first: the inputs' ports, zeros between them)
    const parts = [];
    let next = 63;
    const zeros = (n) => { if (n > 0) parts.push(`${n}'b0`); };
    for (const e of E.filter((x) => x.dir !== 'out').sort((a, b) => b.line - a.line)) { zeros(next - e.line); parts.push(emioPort(e.line)); next = e.line - 1; }
    zeros(next + 1);
    L.push(`    assign ps_emio_i = {${parts.join(', ')}};`);
  }
  if (w.irq) L.push(`    wire        r_${w.irq};`, `    assign ps_irqf2p = {19'd0, r_${w.irq}};   // IRQ_F2P[0], a high level: the PS's interrupt 61`);
  // (the registers' nets between the slave and the module)
  const reg = (m) => module.ports.find((p) => p.name === m);
  if (map) L.splice(L.indexOf('    reg  [11:0] gp0_awid_q = 12\'d0, gp0_arid_q = 12\'d0;'), 0, ...w.slave.map(([, m]) => `    wire ${vRange(reg(m).width ?? 1).padEnd(7)}r_${m};`));
  if (!module.none) L.push(`    ${module.name} user (`, [...(w.fclk ? [`        .${w.fclk}(fclk)`] : []), ...[...w.slave.map(([, m]) => m), ...(w.irq ? [w.irq] : [])].map((m) => `        .${m}(r_${m})`), ...w.board.map((p) => `        .${p.name}(${p.name})`)].join(',\n'), '    );');
  L.push('endmodule', '');
  return L.join('\n');
}

const vType = (wd) => (wd === 1 ? 'STD_LOGIC' : `STD_LOGIC_VECTOR (${wd - 1} downto 0)`);

function vhdl(top, module, map, w, E, fixedIo, fn) {
  const bus = map || fn, split = map && fn, net = split ? 'gp0_map' : 'gp0';
  const FX = fixedIo ? FIXED : [], own = ownPs7(bus, w, E), clocked = own.some(([n]) => n === 'FCLKCLK');
  const reg = (m) => module.ports.find((p) => p.name === m);
  const vdir = (d) => (d === 'in' ? 'in   ' : d === 'out' ? 'out  ' : 'inout');
  const ports = [...FX.map(([n, , wd]) => [n, 'inout', vType(wd)]), ...w.board.map((p) => [p.name, vdir(p.dir).trim(), vType(p.width ?? 1)]),
    ...E.map((e) => [emioPort(e.line), e.dir, 'STD_LOGIC'])];
  const pw = Math.max(...ports.map((p) => p[0].length));
  const L = [header(top, module, map, E, fn, '--'),
    'library IEEE;', 'use IEEE.STD_LOGIC_1164.ALL;', 'library UNISIM;', 'use UNISIM.VCOMPONENTS.ALL;', '', `entity ${top} is`,
    ...ports.map((p, i) => `${i ? '           ' : '    Port ( '}${p[0].padEnd(pw)} : ${p[1].padEnd(5)} ${p[2]}${i === ports.length - 1 ? ');' : ';'}`), `end ${top};`, '',
    `architecture rtl of ${top} is`,
    '    component PS7', '        port (', [...FX.map(([, ps, wd]) => `            ${ps} : inout ${vType(wd)}`), ...own.map(([n, d, wd]) => `            ${n} : ${d} ${vType(wd)}`)].join(';\n'), '        );', '    end component;',
    ...(fixedIo ? ['    component BIBUF', '        port ( IO : inout STD_LOGIC; PAD : inout STD_LOGIC );', '    end component;'] : []),
    ...(clocked ? ['    component BUFG', '        port ( I : in STD_LOGIC; O : out STD_LOGIC );', '    end component;'] : []),
    ...FX.map(([, ps, wd]) => `    signal ps_${ps.toLowerCase()} : ${vType(wd)};`), ...(bus ? ['    signal fclk_clk, fclk_resetn : STD_LOGIC_VECTOR (3 downto 0);'] : clocked ? ['    signal fclk_clk : STD_LOGIC_VECTOR (3 downto 0);'] : []),
    ...(clocked ? ['    signal fclk : STD_LOGIC;'] : []), ...own.filter(([n]) => !/^FCLK/.test(n)).map(([, , wd, wire]) => `    signal ${wire} : ${vType(wd)};`),
    ...(bus ? ['    signal gp0_awid_q, gp0_arid_q : STD_LOGIC_VECTOR (11 downto 0) := (others => \'0\');'] : []), ...(split ? splitNets(true) : []),
    ...w.slave.map(([, m]) => `    signal r_${m} : ${vType(reg(m).width ?? 1)};`), ...(w.irq ? [`    signal r_${w.irq} : STD_LOGIC;`] : []), 'begin', `    -- the PS7: ${fixedIo ? 'its fixed IO through BIBUFs' : 'its fixed IO the PS\'s own pins (none in this flow)'}${clocked ? ', FCLK_CLK0 through a BUFG' : ''}`,
    '    ps7_i : PS7', '        port map (', [...FX.map(([, ps]) => `            ${ps} => ps_${ps.toLowerCase()}`), ...own.map(([n, , , net]) => `            ${n} => ${net}`)].join(',\n'), '        );'];
  for (const [n, ps, wd] of FX) {
    const s = ps.toLowerCase();
    if (wd === 1) L.push(`    bibuf_${s} : BIBUF port map ( IO => ps_${s}, PAD => ${n} );`);
    else L.push(`    bibuf_${s} : for i in 0 to ${wd - 1} generate`, `        b : BIBUF port map ( IO => ps_${s}(i), PAD => ${n}(i) );`, '    end generate;');
  }
  if (clocked) L.push('    bufg_fclk0 : BUFG port map ( I => fclk_clk(0), O => fclk );');
  if (bus) L.push('    gp0_aclk <= fclk;', '',
    '    -- M_AXI_GP0 (AXI3) to AXI4-Lite: single beats, each ID given back with its response, RLAST high',
    '    process (fclk)', '    begin', '        if rising_edge(fclk) then', '            if gp0_awvalid = \'1\' and gp0_awready = \'1\' then gp0_awid_q <= gp0_awid; end if;',
    '            if gp0_arvalid = \'1\' and gp0_arready = \'1\' then gp0_arid_q <= gp0_arid; end if;', '        end if;', '    end process;',
    '    gp0_bid <= gp0_awid_q;', '    gp0_rid <= gp0_arid_q;', '    gp0_rlast <= \'1\';', '');
  if (split) L.push(...splitVhdl(fn));
  if (map) L.push(`    regs : entity work.${map.name}`, '        port map (', ['            s_axi_aclk => fclk', '            s_axi_aresetn => fclk_resetn(0)', '            s_axi_awaddr => gp0_awaddr(11 downto 0)',
      `            s_axi_awvalid => ${net}_awvalid`, `            s_axi_awready => ${net}_awready`, '            s_axi_wdata => gp0_wdata', '            s_axi_wstrb => gp0_wstrb', `            s_axi_wvalid => ${net}_wvalid`,
      `            s_axi_wready => ${net}_wready`, `            s_axi_bresp => ${net}_bresp`, `            s_axi_bvalid => ${net}_bvalid`, `            s_axi_bready => ${net}_bready`, '            s_axi_araddr => gp0_araddr(11 downto 0)',
      `            s_axi_arvalid => ${net}_arvalid`, `            s_axi_arready => ${net}_arready`, `            s_axi_rdata => ${net}_rdata`, `            s_axi_rresp => ${net}_rresp`, `            s_axi_rvalid => ${net}_rvalid`,
      `            s_axi_rready => ${net}_rready`, ...w.slave.map(([s, m]) => `            ${s} => r_${m}`)].join(',\n'), '        );');
  if (fn) L.push(...fnVhdl(fn, split ? 'gp0_fn' : 'gp0'));
  if (E.length) L.push('    -- the PS\'s GPIO over EMIO: an output its data, a pin both ways driven while its enable (DIRM and OEN) is high',
    ...E.filter((e) => e.dir !== 'in').map((e) => `    ${emioPort(e.line)} <= ps_emio_o(${e.line})${e.dir === 'inout' ? ` when ps_emio_tn(${e.line}) = '1' else 'Z'` : ''};`),
    ...(E.some((e) => e.dir !== 'out') ? [`    ps_emio_i <= (${E.filter((e) => e.dir !== 'out').map((e) => `${e.line} => ${emioPort(e.line)}`).join(', ')}, others => '0');`] : []));
  if (w.irq) L.push(`    ps_irqf2p <= (0 => r_${w.irq}, others => '0');   -- IRQ_F2P[0], a high level: the PS's interrupt 61`);
  if (!module.none) L.push(`    user : entity work.${module.name}`, '        port map (', [...(w.fclk ? [`            ${w.fclk} => fclk`] : []), ...[...w.slave.map(([, m]) => m), ...(w.irq ? [w.irq] : [])].map((m) => `            ${m} => r_${m}`), ...w.board.map((p) => `            ${p.name} => ${p.name}`)].join(',\n'), '        );');
  L.push('end rtl;', '');
  return L.join('\n');
}

/**
 * The PL's top of a Zynq node: its module `module` ({ name, ports: [{ name, dir, width }] }) and its AXI4-Lite register map
 * `map` (core/regmap.js; null: none) and its PS's EMIO lines `emio` ([{ line, dir }], given back with their ports, #9245) and its
 * program's function in the PL `fn` ({ name: the module Silinx HLS makes of it, aw: its AXI4-Lite address's bits, base: its window's address }, #9246), `pins` the node's (a module's port on a board's pin); fixedIo: the PS7's fixed IO brought out
 * (Vivado's; false the Silinx toolchain's, whose flow has no PS pins: the PS7's MIO and DDR left unconnected): { code, file (`<module>_zynq.v` | `.vhd`),
 * top (`<module>_zynq`), emio, errors } (errors: the module's ports that do not meet the map's registers; no code then).
 */
export function zynqPlTop({ module, map = null, pins = {}, emio = [], fn = null, lang = 'vhdl', fixedIo = true }) {
  if (!map && !fn && !emio.length) return { errors: [`${module.name} has no PS–PL register map and no EMIO line: its PL needs no top of Silinx's`] };
  if (map && map.bus !== 'axi') return { errors: [`the register map ${map.name} is not on AXI4-Lite: its bus is ${map.bus}`] };
  const w = plTopWiring(module, map, pins), errors = [...w.errors, ...emioErrors(emio, module), ...(fn ? fnErrors(fn, module, map) : [])];
  const top = `${module.name}_zynq`;
  if (errors.length) return { top, errors };
  const V = lang === 'vhdl', E = [...emio].sort((a, b) => a.line - b.line);
  return { code: (V ? vhdl : verilog)(top, module, map, w, E, fixedIo, fn), file: `${top}.${V ? 'vhd' : 'v'}`, top, emio: E.map((e) => ({ line: e.line, dir: e.dir, port: emioPort(e.line) })), errors: [] };
}
