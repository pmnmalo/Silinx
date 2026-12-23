// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The registers of a Zynq's program's function in the PL (#9246, step 2), on M_AXI_GP0 in the PL's top (core/zynq-pl-top.js):
// the module Silinx HLS makes of the function, its s_axi_control slave (core/c-axi-lite.js) on the bridge's AXI4-Lite nets;
// and, beside a register map's slave, the two told apart by the address: the function's window its own 4 KB, every other
// address the map's, as with no function. A write is given to one slave from its address to its response, a read to its
// data: the next one waits, so that a response is always the slave's that was asked.
// Isomorphic ES module, no DOM.
//
//   fn: { name: the module's, aw: its address's bits (gen.axi.lite[0].aw), base: its window's address }
//
// A read's address is offered to its slave once (gp0_rd_taken): the map's slave can lose a second one queued while its
// first response waits. A write needs no such flag: each of the two takes a write's address only while it is idle, its last
// response taken (core/c-axi-lite.js's wIdle, core/regmap-axi.js's axi_aw_en). A third kind of slave must be shown to.

const PAGE = 0x1000, GP0_BASE = 0x40000000;
/** The function's registers' window on M_AXI_GP0: beside the register map's default (core/regmap.js AXI_BASE). */
export const PL_FUNCTION_BASE = 0x43C10000;
/** The window's address as the program writes it. */
export const windowHex = (fn) => `0x${fn.base.toString(16).toUpperCase().padStart(8, '0')}`;
const page = (fn) => (fn.base / PAGE).toString(16).padStart(5, '0');

/** Why the function `fn` cannot be in the top of `module` (its `none`: a device's name, with no module, #9657) beside the register map `map` (or null), each a sentence. */
export function fnErrors(fn, module, map) {
  const errors = [], same = (a, b) => a.toLowerCase() === b.toLowerCase();
  if (!Number.isInteger(fn.aw) || fn.aw < 5 || fn.aw > 12) errors.push(`the function ${fn.name}'s registers have an address of ${fn.aw} bits: 5 to 12 fit its 4 KB window`);
  if (!Number.isInteger(fn.base) || fn.base % PAGE || fn.base < 0x40000000 || fn.base >= 0x80000000) errors.push(`the function ${fn.name}'s window is not a 4 KB page of M_AXI_GP0's 0x40000000 to 0x7FFFFFFF`);
  else if (map && fn.base === Math.floor(map.base / PAGE) * PAGE) errors.push(`the function ${fn.name}'s window, ${windowHex(fn)}, is the register map ${map.name}'s`);
  for (const n of [fn.name, `${fn.name}_core`]) {   // (the two modules Silinx HLS makes)
    if ((!module.none && same(n, module.name)) || same(n, `${module.name}_zynq`)) errors.push(`the function ${fn.name} in the PL makes a module ${n}, the name of the device's own: rename one of them`);
    else if (map && same(n, map.name)) errors.push(`the function ${fn.name} in the PL makes a module ${n}, the register map's name: rename one of them`);
  }
  return errors;
}

// a slave's own nets, [name, width]; the address, the data written and its strobes are the bridge's
const NETS = [['awvalid', 1], ['awready', 1], ['wvalid', 1], ['wready', 1], ['bresp', 2], ['bvalid', 1], ['bready', 1],
  ['arvalid', 1], ['arready', 1], ['rdata', 32], ['rresp', 2], ['rvalid', 1], ['rready', 1]];
// to a slave: [its net, the transfer it belongs to, only while its address is not taken]; from the slave chosen: its nets
const TO = [['awvalid', 'wr'], ['wvalid', 'wr'], ['bready', 'wr'], ['arvalid', 'rd', true], ['rready', 'rd']];
const FROM = [['awready', 'wr'], ['wready', 'wr'], ['bvalid', 'wr'], ['arready', 'rd', true], ['rvalid', 'rd']];
const SLAVES = ['gp0_map', 'gp0_fn'];
const WHY = (c) => [`    ${c} the function's window beside the map's: a write one slave's from its address to its response, a read to its data`];

/** The declarations of the two slaves' nets and of the choice between them. */
export function splitNets(vhdl) {
  const own = SLAVES.flatMap((s) => NETS.map(([n, w]) => [`${s}_${n}`, w]));
  if (vhdl) return [...own.map(([n, w]) => `    signal ${n} : ${w === 1 ? 'STD_LOGIC' : `STD_LOGIC_VECTOR (${w - 1} downto 0)`};`),
    '    signal gp0_wr_busy, gp0_wr_fn, gp0_rd_busy, gp0_rd_fn, gp0_rd_taken : STD_LOGIC := \'0\';'];
  return [...own.map(([n, w]) => `    wire ${(w === 1 ? '' : `[${w - 1}:0]`).padEnd(7)}${n};`),
    '    reg         gp0_wr_busy = 1\'b0, gp0_wr_fn = 1\'b0, gp0_rd_busy = 1\'b0, gp0_rd_fn = 1\'b0, gp0_rd_taken = 1\'b0;'];
}

/** The choice between the map's slave and the function's, in Verilog. */
export function splitVerilog(fn) {
  const at = (a) => `gp0_${a}[31:12] == 20'h${page(fn)}`;
  return [...WHY('//'), '    always @(posedge fclk) begin', '        if (!fclk_resetn[0]) begin',
    '            gp0_wr_busy <= 1\'b0;', '            gp0_rd_busy <= 1\'b0;', '            gp0_rd_taken <= 1\'b0;', '        end else begin',
    '            if (!gp0_wr_busy) begin', '                gp0_wr_busy <= gp0_awvalid;', `                gp0_wr_fn <= ${at('awaddr')};`,
    '            end else if (gp0_bvalid && gp0_bready)', '                gp0_wr_busy <= 1\'b0;',
    '            if (!gp0_rd_busy) begin', '                gp0_rd_busy <= gp0_arvalid;', `                gp0_rd_fn <= ${at('araddr')};`,
    '            end else if (gp0_rvalid && gp0_rready) begin', '                gp0_rd_busy <= 1\'b0;', '                gp0_rd_taken <= 1\'b0;',
    '            end else if (gp0_arvalid && gp0_arready)', '                gp0_rd_taken <= 1\'b1;', '        end', '    end',
    ...SLAVES.flatMap((s, k) => TO.map(([n, x, once]) => `    assign ${s}_${n} = gp0_${n} && gp0_${x}_busy && ${k ? '' : '!'}gp0_${x}_fn${once ? ` && !gp0_${x}_taken` : ''};`)),
    ...FROM.map(([n, x, once]) => `    assign gp0_${n} = gp0_${x}_busy${once ? ` && !gp0_${x}_taken` : ''} && (gp0_${x}_fn ? gp0_fn_${n} : gp0_map_${n});`),
    ...[['bresp', 'wr'], ['rresp', 'rd'], ['rdata', 'rd']].map(([n, x]) => `    assign gp0_${n} = gp0_${x}_fn ? gp0_fn_${n} : gp0_map_${n};`), ''];
}

/** The same in VHDL. */
export function splitVhdl(fn) {
  const at = (n, a) => [`                    if gp0_${a}(31 downto 12) = x"${page(fn)}" then gp0_${n}_fn <= '1'; else gp0_${n}_fn <= '0'; end if;`];
  return [...WHY('--'), '    process (fclk)', '    begin', '        if rising_edge(fclk) then', '            if fclk_resetn(0) = \'0\' then',
    '                gp0_wr_busy <= \'0\';', '                gp0_rd_busy <= \'0\';', '                gp0_rd_taken <= \'0\';', '            else',
    '                if gp0_wr_busy = \'0\' then', '                    gp0_wr_busy <= gp0_awvalid;', ...at('wr', 'awaddr'),
    '                elsif gp0_bvalid = \'1\' and gp0_bready = \'1\' then', '                    gp0_wr_busy <= \'0\';', '                end if;',
    '                if gp0_rd_busy = \'0\' then', '                    gp0_rd_busy <= gp0_arvalid;', ...at('rd', 'araddr'),
    '                elsif gp0_rvalid = \'1\' and gp0_rready = \'1\' then', '                    gp0_rd_busy <= \'0\';', '                    gp0_rd_taken <= \'0\';',
    '                elsif gp0_arvalid = \'1\' and gp0_arready = \'1\' then', '                    gp0_rd_taken <= \'1\';', '                end if;',
    '            end if;', '        end if;', '    end process;',
    ...SLAVES.flatMap((s, k) => TO.map(([n, x, once]) => `    ${s}_${n} <= gp0_${n} and gp0_${x}_busy and ${k ? '' : 'not '}gp0_${x}_fn${once ? ` and not gp0_${x}_taken` : ''};`)),
    ...FROM.map(([n, x, once]) => `    gp0_${n} <= gp0_${x}_busy and ${once ? `not gp0_${x}_taken and ` : ''}((gp0_${x}_fn and gp0_fn_${n}) or (not gp0_${x}_fn and gp0_map_${n}));`),
    ...[['bresp', 'wr'], ['rresp', 'rd'], ['rdata', 'rd']].map(([n, x]) => `    gp0_${n} <= gp0_fn_${n} when gp0_${x}_fn = '1' else gp0_map_${n};`), ''];
}

// the function's module's ports and what each is given; `net` the prefix of its handshakes' nets
const ports = (fn, net, slice) => [['ap_clk', 'fclk'], ['ap_rst_n', slice('fclk_resetn', 0)],
  ...['AW', 'AR'].map((c) => [`s_axi_control_${c}ADDR`, slice(`gp0_${c.toLowerCase()}addr`, fn.aw - 1, 0)]), ['s_axi_control_WDATA', 'gp0_wdata'], ['s_axi_control_WSTRB', 'gp0_wstrb'],
  ...NETS.map(([n]) => [`s_axi_control_${n.toUpperCase()}`, `${net}_${n}`])];
const WHAT = (fn) => `${fn.name}: a function of the PS's program, by Silinx HLS; its interrupt is not used, the program waits for ap_done`;

/** The function's module in the top, in Verilog. */
export const fnVerilog = (fn, net) => [`    // ${WHAT(fn)}`, `    ${fn.name} func (`,
  [...ports(fn, net, (n, hi, lo) => `${n}[${hi}${lo === undefined ? '' : `:${lo}`}]`).map(([p, n]) => `        .${p}(${n})`), '        .interrupt()'].join(',\n'), '    );'];

/** The same in VHDL. */
export const fnVhdl = (fn, net) => [`    -- ${WHAT(fn)}`, `    func : entity work.${fn.name}`, '        port map (',
  [...ports(fn, net, (n, hi, lo) => `${n}(${hi}${lo === undefined ? '' : ` downto ${lo}`})`).map(([p, n]) => `            ${p} => ${n}`), '            interrupt => open'].join(',\n'), '        );'];

/** What to say when a run ended while the program waited for `name`'s ap_done (accesses: those of M_AXI_GP0's window in
 *  order, { op, off, value, t } in ps, core/zynq-ps-sim.js's pl): a function that never ends in the PL, or a run too
 *  short; null when it was waiting for nothing. */
export function unfinished(accesses, { name, base = PL_FUNCTION_BASE }) {
  const ctrl = base - GP0_BASE, last = accesses.at(-1);
  if (last?.op !== 'read' || last.off !== ctrl || Number(last.value) & 2) return null;
  const start = accesses.findLast((a) => a.op === 'write' && a.off === ctrl);
  const us = (ps) => `${Number((ps / 1e6).toFixed(3))} µs`;
  return `${name}, in the PL, had not finished when the run ended: started at ${us(start?.t ?? 0)}, its ap_done still 0 at ${us(last.t)} (a function that never ends, or a run too short)`;
}
