// Silinx HLS (#1893): the co-simulation's model of the AXI buses (core/c-cosim.js): the part of its test bench that stands
// for the function's own ports and drives the generated module through its AXI interfaces: a call's arguments written to the
// AXI4-Lite registers, its start, its end read back and its results; a master's reads and writes on the test bench's
// memories, a beat a cycle, as Vitis HLS's co-simulation serves them (#2613). With delays, each channel's handshake now and
// then late (the tests: a module that takes a beat before its handshake is found). A response not OKAY is printed as a
// fault. Isomorphic ES module: no DOM and no Node APIs.
//
//   axiModel(gen, { delays }) -> { ports: the function's ports without the masters' memories', regs: those the model
//     drives, body: its lines, in the test bench's module }
import { vlogRange } from './hdl-emit.js';

const W = vlogRange;
const HS = ['ap_start', 'ap_done', 'ap_idle', 'ap_ready'];

export function axiModel(gen, { delays = false } = {}) {
  const { lite, ret, view, buses } = gen.axi;
  const served = new Set((buses || []).flatMap((b) => b.clients.flatMap((c) => ['address0', 'ce0', 'we0', 'd0', 'q0'].map((k) => `${c.name}_${k}`))));
  const own0 = view.ports.filter((p) => !served.has(p.name));
  const regs = new Set(own0.filter((p) => p.dir === 'out' && (HS.includes(p.name) || !gen.ports.some((q) => q.name === p.name))).map((p) => p.name));
  const late = (k) => (delays ? `ap_lfsr[${k}]` : "1'b0");
  const L = [];
  const hs = view.ports.some((p) => p.name === 'ap_start');
  if (hs) L.push('  initial begin ap_done = 0; ap_idle = 1; ap_ready = 0; end');
  const P = [{ name: 'ap_clk', v: 'ap_clk' }, { name: 'ap_rst_n', v: 'ap_rst_n' }];
  L.push('  wire ap_rst_n = !ap_rst;', '  reg [15:0] ap_lfsr = 16\'hace1;', '  always @(posedge ap_clk) ap_lfsr <= {ap_lfsr[14:0], ap_lfsr[15] ^ ap_lfsr[13] ^ ap_lfsr[12] ^ ap_lfsr[10]};');
  for (const m of lite) {
    const S = (n) => `s_axi_${m.bundle}_${n}`;
    L.push(`  reg ${S('AWVALID')} = 0, ${S('WVALID')} = 0, ${S('ARVALID')} = 0, ${S('RREADY')} = 0, ${S('BREADY')} = 0;`, `  reg [${m.aw - 1}:0] ${S('AWADDR')} = 0, ${S('ARADDR')} = 0;`, `  reg [31:0] ${S('WDATA')} = 0;`, `  reg [3:0] ${S('WSTRB')} = 0;`,
      `  wire ${S('AWREADY')}, ${S('WREADY')}, ${S('ARREADY')}, ${S('RVALID')}, ${S('BVALID')};`, `  wire [31:0] ${S('RDATA')};`, `  wire [1:0] ${S('RRESP')}, ${S('BRESP')};`,
      `  reg [31:0] rd_${m.bundle};`,
      // (each signal changed after the clock's edge; a READY or VALID seen at the falling edge holds at the next rising one)
      `  task wr_${m.bundle}(input [31:0] a, input [31:0] d); begin`,
      `    ${S('AWADDR')} = a; ${S('AWVALID')} = 1;`,
      `    @(negedge ap_clk); while (!${S('AWREADY')}) @(negedge ap_clk);`, `    @(posedge ap_clk); #2 ${S('AWVALID')} = 0;`,
      `    if (${late(0)}) begin @(posedge ap_clk); #2; end`,
      `    ${S('WDATA')} = d; ${S('WSTRB')} = 4'hf; ${S('WVALID')} = 1;`,
      `    @(negedge ap_clk); while (!${S('WREADY')}) @(negedge ap_clk);`, `    @(posedge ap_clk); #2 ${S('WVALID')} = 0;`,
      `    if (${late(1)}) begin @(posedge ap_clk); #2; end`,
      `    ${S('BREADY')} = 1;`,
      `    @(negedge ap_clk); while (!${S('BVALID')}) @(negedge ap_clk);`, `    if (${S('BRESP')} !== 0) $display("AXI fault: ${S('BRESP')}");`, `    @(posedge ap_clk); #2 ${S('BREADY')} = 0;`, '  end endtask',
      `  task rd_${m.bundle}_at(input [31:0] a); begin`,
      `    ${S('ARADDR')} = a; ${S('ARVALID')} = 1;`,
      `    @(negedge ap_clk); while (!${S('ARREADY')}) @(negedge ap_clk);`, `    @(posedge ap_clk); #2 ${S('ARVALID')} = 0;`,
      `    if (${late(2)}) begin @(posedge ap_clk); #2; end`,
      `    ${S('RREADY')} = 1;`,
      `    @(negedge ap_clk); while (!${S('RVALID')}) @(negedge ap_clk);`, `    rd_${m.bundle} = ${S('RDATA')}; if (${S('RRESP')} !== 0) $display("AXI fault: ${S('RRESP')}");`, `    @(posedge ap_clk); #2 ${S('RREADY')} = 0;`, '  end endtask');
    for (const p of litePorts0(m)) P.push({ name: p, v: p });
  }
  // the memories behind each master, an argument's at an address of its own, above 32 bits
  const keys = [...new Set((buses || []).flatMap((b) => b.clients.map((c) => c.key)))];
  const of = (x) => (buses || []).flatMap((b) => b.clients).filter((c) => c.offset === x).map((c) => c.key);
  const offs = new Set(of('off')), directs = new Set(of('direct'));
  const slots = new Map(keys.map((k, i) => [k, offs.has(k) ? 0 : i + 1]));
  const baseOf = (key) => BigInt(slots.get(key)) << 36n;
  // (offset=direct: the address a port of its own, driven from here; offset=off: 0)
  for (const k of keys.filter((x) => directs.has(x))) { L.push(`  wire [63:0] ap_base_${k} = 64'h${baseOf(k).toString(16)};`); P.push({ name: k, v: `ap_base_${k}` }); }
  for (const b of buses || []) L.push(...masterModel(b, slots, P, late));
  const direct = gen.ports.filter((p) => !['ap_clk', 'ap_rst_n', 'interrupt'].includes(p.name) && !/^[sm]_axi_/.test(p.name) && !directs.has(p.name));
  // (the block protocol's ports the module's own: driven from here, once the registers are written)
  const own = direct.filter((p) => HS.includes(p.name));
  if (own.length) L.push("  reg dut_ap_start = 0;", '  wire dut_ap_done, dut_ap_idle, dut_ap_ready;');
  for (const p of direct) P.push({ name: p.name, v: HS.includes(p.name) ? `dut_${p.name}` : p.name });
  if (gen.ports.some((p) => p.name === 'interrupt')) { L.push('  wire ap_interrupt;'); P.push({ name: 'interrupt', v: 'ap_interrupt' }); }
  L.push(`  ${gen.top} dut(${P.map((x) => `.${x.name}(${x.v})`).join(', ')});`);
  // a call
  const writes = lite.flatMap((m) => m.regs.filter((g) => g.dir === 'in').flatMap((g) => Array.from({ length: g.words }, (_, k) => {
    const hi = Math.min(32 * k + 31, g.w - 1);
    if (g.base) return `      wr_${m.bundle}(${m.aw}'h${(g.off + 4 * k).toString(16)}, 32'h${(k ? baseOf(g.param) >> 32n : baseOf(g.param) & 0xffffffffn).toString(16)});`;
    return `      wr_${m.bundle}(${m.aw}'h${(g.off + 4 * k).toString(16)}, ${g.port}${g.w > 1 ? `[${hi}:${32 * k}]` : ''});`;
  })));
  const reads = lite.flatMap((m) => m.regs.filter((g) => g.dir === 'out').flatMap((g) => {
    const parts = Array.from({ length: g.words }, (_, k) => {
      const hi = Math.min(32 * k + 31, g.w - 1);
      return `      rd_${m.bundle}_at(${g.off + 4 * k}); ${g.port}${g.w > 1 ? `[${hi}:${32 * k}]` : ''} = rd_${m.bundle};`;
    });
    if (!g.ret) parts.push(`      rd_${m.bundle}_at(${g.off + 4 * g.words}); ${g.port}_ap_vld = rd_${m.bundle}[0];`);
    return parts;
  }));
  const vlds = lite.flatMap((m) => m.regs.filter((g) => g.dir === 'out' && !g.ret).map((g) => `${g.port}_ap_vld`));
  const ctlB = lite.find((m) => m.bundle === ret)?.bundle;
  const run = ctlB !== undefined ? [`        wr_${ctlB}(0, 1);`, `        rd_${ctlB}_at(0); while (!rd_${ctlB}[1]) rd_${ctlB}_at(0);`]
    : ['        dut_ap_start = 1;', '        @(negedge ap_clk); while (!dut_ap_done) @(negedge ap_clk);', '        @(posedge ap_clk); #2 dut_ap_start = 0;'];
  L.push(...vlds.map((v) => `  initial ${v} = 0;`));
  if (hs) {
    L.push('  initial begin', '    forever begin', '      @(posedge ap_clk);', '      if (ap_start && !ap_rst) begin', '        #2 ap_idle = 0;', ...writes.map((s) => `  ${s}`),
      ...run, ...reads.map((s) => `  ${s}`), '        ap_done = 1; ap_ready = 1;', '        @(posedge ap_clk); #2 ap_done = 0; ap_ready = 0; ap_idle = 1;', ...vlds.map((v) => `        ${v} = 0;`), '      end', '    end', '  end');
  }
  return { ports: own0, regs, body: L };
}

const QUEUE = 4;   // (the bursts asked and not served yet, at most)

/** A bundle's slave: its reads and writes, each a burst of ARLEN + 1 beats, on the test bench's memories (mem_<name>): the
 *  bursts asked wait in a queue, a beat served a cycle. The channels sampled at the clock's edge, driven just after it. */
function masterModel(b, slots, P, late) {
  const M = (n) => `m_axi_${b.bundle}_${n}`, W1 = b.w, BY = W1 / 8, T = b.bundle;
  const out = [];
  for (const [n, w] of [['AWVALID', 1], ['AWADDR', 64], ['AWID', 1], ['AWLEN', 8], ['AWSIZE', 3], ['AWBURST', 2], ['AWLOCK', 2], ['AWCACHE', 4], ['AWPROT', 3], ['AWQOS', 4], ['AWREGION', 4], ['AWUSER', 1],
    ['WVALID', 1], ['WDATA', W1], ['WSTRB', BY], ['WLAST', 1], ['WID', 1], ['WUSER', 1], ['ARVALID', 1], ['ARADDR', 64], ['ARID', 1], ['ARLEN', 8], ['ARSIZE', 3], ['ARBURST', 2], ['ARLOCK', 2], ['ARCACHE', 4], ['ARPROT', 3], ['ARQOS', 4], ['ARREGION', 4], ['ARUSER', 1], ['RREADY', 1], ['BREADY', 1]]) {
    out.push(`  wire ${W(w)}${M(n)};`);
    P.push({ name: M(n), v: M(n) });
  }
  for (const [n, w] of [['AWREADY', 1], ['WREADY', 1], ['ARREADY', 1], ['RVALID', 1], ['RDATA', W1], ['RLAST', 1], ['RID', 1], ['RUSER', 1], ['RRESP', 2], ['BVALID', 1], ['BRESP', 2], ['BID', 1], ['BUSER', 1]]) {
    out.push(`  reg ${W(w)}${M(n)} = 0;`);
    P.push({ name: M(n), v: M(n) });
  }
  // (a burst: its address, its beats less 1, a beat's bytes; the first of the queue served, its beats so far counted)
  for (const c of ['r', 'w']) out.push(`  reg [63:0] ${c}a_${T} [0:${QUEUE - 1}]; reg [8:0] ${c}l_${T} [0:${QUEUE - 1}]; reg [2:0] ${c}s_${T} [0:${QUEUE - 1}]; integer ${c}h_${T} = 0, ${c}n_${T} = 0, ${c}i_${T} = 0, ${c}b_${T}; reg [63:0] ${c}e_${T}; reg ${c}f_${T};`);
  out.push(`  reg [63:0] ara_${T}, awa_${T}; reg [8:0] arl_${T}, awl_${T}; reg [2:0] ars_${T}, aws_${T}; reg arf_${T}, awf_${T}, bf_${T}, wl_${T}x; reg [1:0] arb_${T}, awb_${T}; integer bn_${T} = 0; reg [${W1 - 1}:0] wd_${T}; reg [${BY - 1}:0] wm_${T};`);
  // (a beat's elements, each its client's: from the address; a burst's beats a bus's width each, #2276)
  const beat = (c) => `${c}e_${T} = ${c}a_${T}[${c}h_${T}][35:0] + (${c}i_${T} << ${c}s_${T}[${c}h_${T}]); ${c}e_${T} = ${c}e_${T} - ${c}e_${T} % ${BY};`;
  const each = (c, x, text) => {
    // (the element at a byte of the array: each array of the struct, the outermost first, takes its number and leaves the rest)
    if (x.unit) {
      // (a struct in one beat or two, #10828: a unit of its bytes at a time, text given its place in the struct)
      const o = `(${c}e_${T} + ${c}b_${T} - ${x.off})`;
      return `if (${c}a_${T}[${c}h_${T}][39:36] == ${slots.get(x.key)}) for (${c}b_${T} = 0; ${c}b_${T} < ${BY}; ${c}b_${T} = ${c}b_${T} + ${x.unit}) if (${c}e_${T} + ${c}b_${T} >= ${x.off}${x.n ? ` && ${o} / ${x.bytes} < ${x.n}` : ''}) begin ${text(`${o} / ${x.bytes}`, `(${o} % ${x.bytes} * 8)`)} end`;
    }
    const e = `(${c}e_${T} + ${c}b_${T})`, steps = [...(x.steps ?? [])].reverse(), rest = [`(${e} - ${x.off})`], within = [`${e} >= ${x.off}`];
    let at = null;
    [...steps.map((s) => s.stride), x.stride].forEach((s, k) => {
      const num = `(${rest.at(-1)} / ${s})`;
      if (k) within.push(`${num} < ${steps[k - 1].n}`);
      at = at === null ? num : `(${at} * ${steps[k - 1].n} + ${num})`;
      rest.push(`(${rest.at(-1)} % ${s})`);
    });
    return `if (${c}a_${T}[${c}h_${T}][39:36] == ${slots.get(x.key)}) for (${c}b_${T} = 0; ${c}b_${T} < ${BY}; ${c}b_${T} = ${c}b_${T} + ${x.bytes}) if (${within.join(' && ')} && ${rest.at(-1)} == 0${x.n ? ` && ${at} < ${x.n}` : ''}) begin ${text(at)} end`;
  };
  const reads = b.clients.filter((x) => x.read).map((x) => `        ${each('r', x, (at, o) => `${M('RDATA')} = ${M('RDATA')} | ((${W1}'d0 | ${o ? `((mem_${x.mem}[${at}] >> ${o}) & ${8 * x.unit}'h${'ff'.repeat(x.unit)})` : `mem_${x.mem}[${at}]`}) << (rb_${T} * 8));`)}`);
  const writes = b.clients.filter((x) => x.written).map((x) => {
    const all = (1n << BigInt(x.unit ?? x.bytes)) - 1n, m = `((wm_${T} >> wb_${T}) & ${all})`;
    return `      ${each('w', x, (at, o) => `if (${m} != 0) begin if (${m} != ${all}) $display("AXI fault: ${M('WSTRB')}"); mem_${x.mem}[${at}]${o ? `[${o} +: ${8 * x.unit}]` : ''} = wd_${T} >> (wb_${T} * 8); end`)}`;
  });
  const next = (c) => `${c}h_${T} = (${c}h_${T} + 1) % ${QUEUE}; ${c}n_${T} = ${c}n_${T} - 1; ${c}i_${T} = 0;`;
  const push = (c, X) => [`    if (a${c}f_${T}) begin`, `      if (a${c}b_${T} !== 1) $display("AXI fault: ${M(`${X}BURST`)}");`,
    `      ${c}a_${T}[(${c}h_${T} + ${c}n_${T}) % ${QUEUE}] = a${c}a_${T}; ${c}l_${T}[(${c}h_${T} + ${c}n_${T}) % ${QUEUE}] = a${c}l_${T}; ${c}s_${T}[(${c}h_${T} + ${c}n_${T}) % ${QUEUE}] = a${c}s_${T}; ${c}n_${T} = ${c}n_${T} + 1;`, '    end'];
  const sample = (c, X) => `    a${c}f_${T} = ${M(`${X}VALID`)} && ${M(`${X}READY`)}; a${c}a_${T} = ${M(`${X}ADDR`)}; a${c}l_${T} = ${M(`${X}LEN`)}; a${c}s_${T} = ${M(`${X}SIZE`)}; a${c}b_${T} = ${M(`${X}BURST`)};`;
  out.push('  always @(posedge ap_clk) begin', sample('r', 'AR'), `    rf_${T} = ${M('RVALID')} && ${M('RREADY')};`, '    #1;', ...push('r', 'AR'),
    `    if (rf_${T}) ${M('RVALID')} = 0;`,
    `    if (!${M('RVALID')} && rn_${T} > 0 && !${late(4)}) begin`, `        ${M('RDATA')} = 0; ${beat('r')}`, ...reads,
    `        ${M('RLAST')} = ri_${T} == rl_${T}[rh_${T}]; ${M('RVALID')} = 1; ri_${T} = ri_${T} + 1;`, `        if (${M('RLAST')}) begin ${next('r')} end`, '    end',
    `    ${M('ARREADY')} = rn_${T} < ${QUEUE} && !${late(3)};`, '  end');
  out.push('  always @(posedge ap_clk) begin', sample('w', 'AW'), `    wf_${T} = ${M('WVALID')} && ${M('WREADY')}; wd_${T} = ${M('WDATA')}; wm_${T} = ${M('WSTRB')}; wl_${T}x = ${M('WLAST')}; bf_${T} = ${M('BVALID')} && ${M('BREADY')};`, '    #1;', ...push('w', 'AW'),
    `    if (wf_${T}) begin`, `      if (wl_${T}x !== (wi_${T} == wl_${T}[wh_${T}])) $display("AXI fault: ${M('WLAST')}");`, `      ${beat('w')}`, ...writes,
    `      wi_${T} = wi_${T} + 1;`, `      if (wi_${T} > wl_${T}[wh_${T}]) begin ${next('w')} bn_${T} = bn_${T} + 1; end`, '    end',
    `    if (bf_${T}) ${M('BVALID')} = 0;`,
    `    if (!${M('BVALID')} && bn_${T} > 0 && !${late(7)}) begin ${M('BVALID')} = 1; bn_${T} = bn_${T} - 1; end`,
    `    ${M('WREADY')} = wn_${T} > 0 && !${late(6)}; ${M('AWREADY')} = wn_${T} < ${QUEUE} && !${late(5)};`, '  end');
  return out;
}

const litePorts0 = (m) => ['AWVALID', 'AWREADY', 'AWADDR', 'WVALID', 'WREADY', 'WDATA', 'WSTRB', 'ARVALID', 'ARREADY', 'ARADDR', 'RVALID', 'RREADY', 'RDATA', 'RRESP', 'BVALID', 'BREADY', 'BRESP'].map((n) => `s_axi_${m.bundle}_${n}`);
