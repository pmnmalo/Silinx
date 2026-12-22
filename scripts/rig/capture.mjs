// The test rig's captures (#1830): the signals inside an FPGA's design that the logic analyzer (#3176) reads on its board,
// against the simulation of the same design: around the trigger, each probe the same at every cycle of the clock. Only
// what repeats from the design's own initial values can be compared, whatever the moment the capture is armed and
// whatever the switches and the buttons are at; the simulation says so when a window is not always the same.
//
//   const e = expectedCapture(sources, 'vga', CAPTURES['vga-fpga'])   e: { probes: [{ path, samples: ['0x…'] }], warnings }
import { compile, elaborate, simulate } from '../../core/compile.js';
import { planInsertion } from '../../core/ila-insert.js';
import { captureLinkError } from '../../core/ila-link.js';
import { BOARDS } from '../../core/boards.js';

const eq = (probe, value) => ({ combine: 'and', conditions: [{ probe, op: '=', value }] });
const fall = (probe) => ({ combine: 'and', conditions: [{ probe, op: 'fall' }] });
/** The examples' captures: their settings (silinx.json's `capture`), and `cycles`, the clock's in the simulation (two periods or more). */
export const CAPTURES = {
  'vga-fpga': { cycles: 5000, settings: { probes: ['timing.hc', 'vga_hsync'], clock: 'clk', depth: 16, pre: 4, trigger: fall('vga_hsync') } },
  'stopwatch-fpga': { cycles: 101000, settings: { probes: ['display.count'], clock: 'clk', depth: 16, pre: 4, trigger: eq('display.count', 20) } },
};

/** The capture of `example` on the board `id`, or null: none written for it, or a board the logic analyzer does not read yet. */
export function captureOf(example, id) {
  const b = BOARDS.find((x) => x.id === id);
  return b && !captureLinkError(b.device.family) ? CAPTURES[example] ?? null : null;
}

/** The design's top `top` instantiated as dut with every input but its clock at 0; more: other lines of the bench. */
export function idleTop(design, module, clock, more = '') {
  const pins = design.top.ports.filter((p) => p.dir === 'in').map((p) => `.${p.sig.name}(${p.sig.name.toLowerCase() === clock.toLowerCase() ? 'clk' : `{${p.sig.t.w ?? 1}{1'b0}}`})`);
  return `${module} dut (${[...pins, ...(more ? [more] : [])].join(', ')});`;
}

/** The samples the logic analyzer is to read (`capture`: one of CAPTURES), by the simulation of the design alone. */
export function expectedCapture(sources, top, { settings, cycles }) {
  const design = elaborate(compile(sources), top), { probes, spec, errors } = planInsertion(design, settings);
  if (errors.length) throw new Error(`its capture does not fit the design: ${errors.join(' ')}`);
  // (the bench finds the trigger and says each window whole: the simulator keeps its last 20000 lines, fewer than the cycles)
  const { depth, pre } = spec, W = probes.reduce((n, p) => n + p.width, 0), [c] = settings.trigger.conditions, at = probes.findIndex((p) => p.path === c.probe);
  const bench = `\`timescale 1ns / 1ps
module silinx_rig_tb;
  reg clk = 0;
  always #10 clk = ~clk;
  ${idleTop(design, top, settings.clock)}
${probes.map((p, i) => `  wire [${p.width - 1}:0] p${i};\n  assign p${i} = dut.${p.path};`).join('\n')}
  reg [${probes[at].width - 1}:0] last;
  reg [${depth * W - 1}:0] kept;
  reg [${depth - 1}:0] hits = 0;
  integer n = 0;
  always @(posedge clk) begin
    n = n + 1;
    kept = {kept, ${probes.map((_, i) => `p${i}`).join(', ')}};
    hits = {hits, n > ${pre} && ${c.op === '=' ? `p${at} === ${c.value}` : `last === 1 && p${at} === 0`}};
    last = p${at};
    if (hits[${depth - pre - 1}]) $display("W %b", kept);
  end
endmodule
`;
  const r = simulate([...sources, { path: 'rig/tb.v', lang: 'verilog', text: bench }], 'silinx_rig_tb', { until: cycles * 20 * 1000 });
  if (r.errors.length) throw new Error(`its simulation: ${r.errors.map((e) => `${e.file}:${e.line} ${e.message}`).join('; ')}`);
  const windows = r.sim.log.filter((l) => l.text.startsWith('W ')).map((l) => l.text.slice(2));
  if (windows.length < 2) throw new Error(`its trigger came ${windows.length} time(s) in ${cycles} cycles of its simulation: two at least, to know that it repeats`);
  if (windows.some((w) => w !== windows[0])) throw new Error('its samples around the trigger are not always the same: nothing to compare');
  if (/[^01]/.test(windows[0])) throw new Error('its samples around the trigger are not all known in the simulation: nothing to compare');
  // (a window: its samples oldest first, each its probes in their order)
  const from = probes.map((_, i) => probes.slice(0, i).reduce((n, p) => n + p.width, 0));
  const sample = (k, i) => `0x${BigInt(`0b${windows[0].slice(k * W + from[i], k * W + from[i] + probes[i].width)}`).toString(16)}`;
  return { probes: probes.map((p, i) => ({ path: p.path, samples: Array.from({ length: depth }, (_, k) => sample(k, i)) })),
    warnings: [...(r.lib?.errors ?? []), ...(r.design?.diags ?? [])].map((d) => `WARNING: ${d.file}:${d.line}: ${d.message}`) };
}

/** Why the samples `got` (build/capture.json's probes) are not `expected`, or null: the first cycle that differs. */
export function captureDifference(expected, got, pre) {
  for (const e of expected) {
    const g = got.find((p) => p.path === e.path), k = e.samples.findIndex((s, i) => s !== g?.samples[i]);
    if (k >= 0) return `${e.path} was ${g?.samples[k] ?? 'not read'} ${k === pre ? 'at the trigger' : `${Math.abs(k - pre)} cycle(s) ${k < pre ? 'before' : 'after'} the trigger`}, ${e.samples[k]} in the simulation`;
  }
  return null;
}
