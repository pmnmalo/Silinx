// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The hardware of a function of a Zynq's PS program in the PL (#9246, step 2): from its HLS source, the node's `psFn`
// (core/zynq-ps-map.js; core/zynq-partition.js writes it), the HDL Silinx HLS makes for the PL's top (core/zynq-pl-build.js),
// scheduled for the node's FCLK0 and its device's delays, in the node's language; and the same function for the bench's run
// (core/bench-ps-pl.js PlFunction): its core, as built, behind the registers alone, with no AXI (runHdl).
// Silinx HLS's warnings, on its loops' pipelining, are its report's (View C Synthesis Report), as any C source's build has them.
// Loaded when a node has one: Silinx HLS is not on the page's start-up. Isomorphic ES module, no DOM.
//
//   const fn = plFunction(node, await read(node.psFn));
//   fn -> { error } or { name, base, aw, regs, lang, file, hdl, sequential, fclkHz }
import { cToHdl } from './c-hdl.js';
import { hlsFamilyOf } from './c-report.js';
import { compile, elaborate } from './compile.js';
import { netlistOf } from './compiled-sim.js';
import { baseLang } from './bench-layout.js';
import { nodeDevice } from './bench-fpga-project.js';
import { PL_FUNCTION_BASE } from './zynq-pl-slaves.js';
import { nodePs } from './zynq-ps-clocks.js';
import { ps7Init } from './zynq-ps7.js';
import { psFnName } from './zynq-ps-map.js';

/** The function of node `node`'s HLS source `text` (its psFn's) made into hardware. */
export function plFunction(node, text) {
  const path = node.psFn, name = psFnName(path), lang = baseLang(node) === 'verilog' ? 'verilog' : 'vhdl';
  const fail = (why) => ({ error: `${node.id}: its PL function's source ${path}: ${why}` });
  const fclkHz = ps7Init(nodePs(node)).clocks.fclk0;
  const gen = cToHdl(String(text ?? ''), { file: path, lang, top: name, clock: 1e9 / fclkHz, family: hlsFamilyOf(nodeDevice(node)) });
  if (!gen.ok) return fail(gen.diagnostics.filter((d) => d.severity === 'error').map((d) => `line ${d.line}: ${d.message}`).join('; '));
  if (gen.top !== name) return fail(`it defines no function ${name}`);
  // (its registers its whole interface: no argument on ports of its own, which the top would not wire)
  const map = gen.axi?.lite?.[0], own = gen.ports.filter((p) => !/^(ap_clk|ap_rst_n|interrupt|s_axi_control_\w+)$/.test(p.name)).map((p) => p.name);
  if (!map || own.length || map.regs.some((r) => !r.ret && r.dir !== 'in')) return fail(`${name}'s arguments and its return are all on s_axilite, with no other port (#pragma HLS INTERFACE s_axilite port=…)${own.length ? `: ${own.join(', ')}` : ''}`);
  return { name, base: PL_FUNCTION_BASE, aw: map.aw, regs: map.regs, lang, file: `${name}_hls.${lang === 'vhdl' ? 'vhd' : 'v'}`, hdl: gen.hdl, sequential: !!gen.sequential, fclkHz, report: gen.report };
}

const RUN = 'silinx_fn_run';
const range = (w) => (w === 1 ? '' : `[${w - 1}:0] `);
/** The function `fn`'s core behind its registers, for the run: its arguments as inputs (r<offset>), `start` a clock's pulse
 *  that sets ap_start, held until ap_ready as the slave holds it; `fin` and `rdy` change at each ap_done and ap_ready, the
 *  result kept with ap_done. */
export function runHdl(fn) {
  const ins = fn.regs.filter((r) => !r.ret), ret = fn.regs.find((r) => r.ret);
  const pins = [...(fn.sequential ? [['ap_clk', 'clk']] : []), ['ap_rst', 'rst'], ['ap_start', 'st & ~rst'], ['ap_done', 'done'], ['ap_idle', 'idle'], ['ap_ready', 'ready'],
    ...ins.map((r) => [r.port, `r${r.off}`]), ...(ret ? [['ap_return', 'result']] : [])];
  return [`module ${RUN} (`,
    ['  input wire clk', '  input wire start', ...ins.map((r) => `  input wire ${range(r.w)}r${r.off}`), '  output reg st', '  output wire idle', '  output reg fin', '  output reg rdy',
      ...(ret ? [`  output reg ${range(ret.w)}ret`] : [])].join(',\n'), ');',
    '  reg [1:0] up = 2\'d0;', '  wire rst = ~up[1];', '  wire done, ready;', ...(ret ? [`  wire ${range(ret.w)}result;`] : []),
    `  initial begin st = 1'b0; fin = 1'b0; rdy = 1'b0;${ret ? ` ret = ${ret.w}'d0;` : ''} end`,
    `  ${fn.name}_core core (${pins.map(([p, n]) => `.${p}(${n})`).join(', ')});`,
    '  always @(posedge clk) begin', '    if (rst) up <= up + 2\'d1;',
    '    if (start) st <= 1\'b1;', '    else if (ready & ~rst) st <= 1\'b0;', '    if (ready & ~rst) rdy <= ~rdy;',
    `    if (done & ~rst) begin fin <= ~fin;${ret ? ' ret <= result;' : ''} end`, '  end', 'endmodule', ''].join('\n');
}

/** The run's netlist of `fn`: { json, top } (`run`: Yosys's, the caller's). */
export async function runNetlist(fn, run) {
  const lib = compile([{ path: fn.file, lang: fn.lang, text: fn.hdl }, { path: `${RUN}.v`, lang: 'verilog', text: runHdl(fn) }]);
  const d = elaborate(lib, RUN), bad = (d.diags ?? []).find((x) => x.severity === 'error');
  if (bad) throw new Error(bad.message);
  return netlistOf(d, { run });
}
