// Silinx HLS's report as text (out of core/c-report.js, which exports it still, #1862: it reads no board and no device, so it
// goes with the HLS into its package): the lines of View C Synthesis Report from core/c-hdl.js's report, with its warnings.

/** View C Synthesis Report's lines of cToHdl's result `r` (path: the C source, lang: the HDL's, clock: ns, clockFrom: where it
 *  comes from, hlsClockSource's), and its
 *  warnings (the multipliers' or a pipelined loop's path over the clock): { lines, warnings }. */
export function cReportLines(r, { path, lang, clock, clockFrom }) {
  const rep = r.report;
  const L = [`C Synthesis Report of '${r.top}' (${path}, ${lang === 'vhdl' ? 'VHDL' : 'Verilog'})`, ''];
  // (ap_ctrl_none: no ap_start / ap_done / ap_idle / ap_ready, #1900)
  const ctrl = r.ports.some((p) => p.name === 'ap_continue') ? 'ap_ctrl_chain (ap_clk, ap_rst, ap_start / ap_done / ap_continue / ap_idle / ap_ready)' : r.ports.some((p) => p.name === 'ap_start') ? 'ap_ctrl_hs (ap_clk, ap_rst, ap_start / ap_done / ap_idle / ap_ready)' : 'ap_ctrl_none (ap_clk, ap_rst: running by itself)';
  if (rep.dataflow) L.push(`Module: DATAFLOW, ${ctrl}, ${rep.processes.length} processes running at once`);
  else L.push(rep.sequential ? `Module: sequential, ${ctrl}, ${rep.states} states, ${rep.registerBits} register bits` : r.ports.some((p) => p.name === 'ap_continue') ? `Module: combinational, ${ctrl}` : 'Module: combinational');
  // (the clock it was scheduled for: the board's, #1924; with no board's oscillator the default, #8150)
  L.push(`Target clock: ${clock} ns (${clockFrom})`);
  for (const b of r.blackboxes || []) L.push(`RTL blackbox: ${b.name} is the module ${b.module} (${b.rtl.map((f) => f.path.split('/').pop()).join(', ')})`);
  L.push('', 'Ports:');
  for (const p of r.ports) L.push(`  ${p.name.padEnd(16)} ${p.dir === 'in' ? 'in ' : 'out'} ${String(p.w).padStart(3)} bit${p.w > 1 ? 's' : ''}`);
  // (an AXI master's arrays: their addresses come from outside, and must be as C aligns them, #2454)
  if (r.axi?.buses?.length) {
    L.push('', 'AXI masters:');
    for (const b of r.axi.buses) {
      const align = new Map();
      for (const c of b.clients) align.set(c.key, Math.max(align.get(c.key) ?? 1, c.unit ?? c.bytes));
      L.push(`  ${b.bundle.padEnd(16)} ${b.w} bits; ${[...align].map(([k, n]) => (n > 1 ? `${k} at a multiple of ${n} bytes` : `${k} at any byte`)).join(', ')}`);
    }
  }
  // (a DATAFLOW region's, or of what holds one: the least it takes, `low`, #11215)
  const cycles = (x, low) => (x.max === null ? `at least ${x.min} cycles` : `${low ? 'at least ' : ''}${x.min === x.max ? x.max : `${x.min}-${x.max}`} cycles`);
  const NOT = 'the waits on the FIFOs and buffers not counted', whole = rep.atLeast ? `, ${NOT}` : '', part = (x) => (x.atLeast ? ` (${NOT})` : '');
  // (DATAFLOW, #1707: each process a module, the FIFOs between them)
  if (rep.dataflow) {
    L.push('', 'Processes:');
    // (the region's latency and interval, each process's, #1706)
    L[L.length - 1] = `Processes (the region's latency: ${cycles(rep.latency, rep.atLeast)}; its interval: ${cycles(rep.interval, rep.atLeast)}${whole}):`;
    // (an RTL blackbox's process: its module, its latency the description's or its ap_done's, #2340)
    for (const p of rep.processes) L.push(`  ${p.instance.padEnd(16)} ${p.name}: ${p.blackbox ? `the RTL blackbox ${p.blackbox}, ${p.latency.max === null ? 'ended by its ap_done' : `latency ${cycles(p.latency)}`}` : `${p.states} states, ${p.registerBits} register bits${p.latency ? `, latency ${cycles(p.latency, p.atLeast)}${part(p)}` : ''}`}${p.after.length ? `; starts once ${p.after.join(', ')} ${p.after.length > 1 ? 'are' : 'is'} done` : ''}`);
    if (rep.fifos.length) { L.push('', 'FIFOs:'); for (const f of rep.fifos) L.push(`  ${f.name.padEnd(16)} ${f.depth} words`); }
  }
  // (a function not inlined, a sub-module: its calls, its latency and resources, #1960)
  if (rep.functions?.length) {
    L.push('', `Functions (the module's latency: ${cycles(rep.latency, rep.atLeast)}${whole}):`);
    for (const f of rep.functions) L.push(`  ${f.instance.padEnd(16)} ${f.name}${f.of ? `, in ${f.of}` : ''}: ${f.calls} call${f.calls > 1 ? 's' : ''}; ${f.sequential ? `latency ${cycles(f.latency, f.atLeast)}${part(f)}, ${f.states} states, ${f.registerBits} register bits${f.memories ? `, ${f.memories} memor${f.memories > 1 ? 'ies' : 'y'}` : ''}` : 'combinational'}`);
  }
  if (rep.memories?.length) { L.push('', 'Memories:'); for (const m of rep.memories) L.push(`  ${m.name.padEnd(16)} ${m.words} x ${m.bits} bits, ${m.kind === 'ap_memory' ? 'ap_memory (outside the module)' : m.kind === 'ROM' ? 'a ROM (block RAM)' : m.kind === 'RAM (PIPO)' ? 'a buffer between processes (block RAM)' : 'a RAM (block RAM)'}`); }
  // (local arrays of vectors that the device has no room for whole, core/c-room.js, #2454)
  if (rep.vectors) L.push('', `Local arrays of vectors: read and written an element an access; whole vectors would take fewer cycles, but ${rep.vectors}`);
  if (rep.loops?.length) {
    L.push('', 'Loops:');
    for (const l of rep.loops) {
      const made = [l.unroll === 'whole' ? 'unrolled' : l.unroll ? `unrolled by ${l.unroll}` : null, l.pipeline ? (l.auto ? 'pipelined automatically, as Vitis HLS does' : `pipelined, II=${l.pipeline} asked`) : null].filter(Boolean).join(', ');
      const count = l.trip !== null ? `${l.trip} iterations` : l.max !== null ? `up to ${l.max} iterations` : 'iterations unknown';
      L.push(`  ${l.name ? `${l.name} (line ${l.line})` : `line ${String(l.line).padEnd(4)}`} ${count}; ${l.unroll === 'whole' ? 'in the state it is in' : `II=${l.ii}`}${l.depth > 1 ? ` (an iteration over ${l.depth} cycles)` : ''}${l.cycles !== null ? `, ${l.atLeast ? 'at least ' : ''}${l.cycles} cycles${part(l)}` : ''}${made ? `; ${made}` : ''}`);
      if (l.rolled) L.push(`${' '.repeat(12)}not unrolled, as its UNROLL asks: ${l.rolled}`);
      // (what is proved the least, and what keeps it from less, #10171; what is not proved is not said)
      const p = l.least;
      if (p) L.push(`${' '.repeat(12)}${p.why ? `the least II possible${p.clock ? ' at this clock' : ''}: ${p.why}` : 'the least II there is'}${p.depth && l.depth > 1 ? `${p.why ? ';' : ','} an iteration in the fewest cycles possible at this clock` : ''}`);
    }
  }
  // (the states whose operations take several cycles, those proved to take the fewest, #10171)
  if (rep.chains?.length) {
    const n = rep.chains.length, least = rep.chains.filter((c) => c.least).length;
    L.push('', `Operations over several cycles: ${n} state${n > 1 ? 's' : ''}${!least ? '' : least < n ? `, ${least} of them in the fewest cycles possible at this clock` : `, ${n > 1 ? 'each ' : ''}in the fewest cycles possible at this clock`}`);
  }
  if (rep.units?.length) {
    // (the multiplications of different states bound to one unit, #2125)
    L.push('', `Multipliers: ${rep.units.length} unit${rep.units.length > 1 ? 's' : ''}, ${rep.blocks} multiplier block${rep.blocks > 1 ? 's' : ''}`);
    for (const [k, u] of rep.units.entries()) L.push(`  mul_${k}`.padEnd(18) + `${u.a} x ${u.b} bits, ${u.blocks} block${u.blocks > 1 ? 's' : ''}; ${u.uses} use${u.uses > 1 ? 's' : ''}, ${u.inputs} input${u.inputs > 1 ? 's' : ''} multiplexed`);
  }
  const warnings = [];
  if (rep.unitsNs > clock + 1e-9) warnings.push(`WARNING:SilinxC - "${path}": the multipliers' multiplexers make a path of about ${rep.unitsNs.toFixed(1)} ns, over the ${clock} ns clock (their operands held in registers where that makes it shorter, #2273): a slower clock makes it fit`);
  // (a pipelined loop too slow for the clock: by its path once routed, where the family's is measured, #10292; else one that
  // Silinx cannot make in stages, its accesses a state each: its II kept, #2080; the others' iteration over several cycles, #2182)
  for (const l of rep.slowLoops || []) {
    const stages = '(its accesses a state each: Silinx adds no pipeline stages to it)', at = `WARNING:SilinxC - "${path}" line ${l.line}: this pipelined loop`;
    warnings.push(l.routed ? `${at} may not reach the ${clock} ns clock: a path of about ${(Math.ceil(l.ns * 10 - 1e-6) / 10).toFixed(1)} ns in one cycle once placed and routed${l.unstaged ? ` ${stages}` : ''}; an ap_clk of that period, or longer, makes it fit`
      : `${at}'s iteration does not fit the ${clock} ns clock: a path of about ${l.ns.toFixed(1)} ns in one cycle ${stages}; a slower clock, or #pragma HLS PIPELINE off, makes it fit`);
  }
  // (an AXI master's path, #10350: an estimate, too low by up to a third for the larger ones: whole ns, and no clock advised by it)
  if (rep.busNs) warnings.push(`WARNING:SilinxC - "${path}": the function's AXI master (m_axi) may not reach the ${clock} ns clock: a path of about ${Math.floor(rep.busNs)} ns in one cycle once placed and routed (an estimate, often too low); the implementation's timing report gives the ap_clk it needs`);
  return { lines: L, warnings };
}
