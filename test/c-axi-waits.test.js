// Silinx HLS: an m_axi master over a bus that makes it wait (#10350): a slave that holds back ARREADY, RVALID, AWREADY, WREADY
// and BVALID at random and writes a burst into its memory only when it answers it, bursts that meet a 4 KB boundary, end a
// beat short of it or a beat past it, a full write ring that wraps, reads of beats still in the ring. The memory after
// each run against a model (the same loop, run), and AXI's rules checked at each edge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { simulate } from '../core/compile.js';

const N = 128;   // (the array's elements)
const LOOPS = {
  'a full ring that wraps': 'for (int i = 0; i < 120; i++) d[i] = i * 3 + 1;',
  'in place': 'for (int i = 0; i < 60; i++) d[i] = d[i] + i;',
  'a read of a beat still in the ring': 'for (int i = 3; i < 70; i++) d[i] = d[i - 3] + 1;',
  'written, then read': 'int s = 0; for (int i = 0; i < 40; i++) d[i] = i * 5; for (int i = 0; i < 40; i++) s += d[i]; d[100] = s;',
  'backwards': 'for (int i = 40; i >= 0; i--) d[i] = d[i] + d[i + 1];',
  'the last beat written again': 'for (int i = 0; i < 90; i++) d[i >> 1] = i;',
  'the first beat written again, the burst it is in asked': 'for (int k = 0; k < 4; k++) for (int i = 0; i < 24; i++) d[i < 20 ? i : 0] = i + k;',
  'any element': 'for (int i = 0; i < 50; i++) d[(i * 7) & 63] = d[(i * 5) & 63] + i;',
};
// (elements narrower than the bus: the last beat kept while another may still go into it, unless the burst must go out)
// (a burst that takes that last beat too early writes the same memory, in more cycles: not seen here, but by the cycles
// counted in test/c-axi-burst.test.js, its bursts of 10 shorts and its bus of 128 bits)
const NARROW = {
  'bytes written': ['unsigned char', 'for (int i = 0; i < 120; i++) d[i] = i * 3 + 1;'],
  'bytes, one still in the ring read': ['unsigned char', 'for (int i = 5; i < 120; i++) d[i] = d[i - 5] + i;'],
  'bytes far from each other': ['unsigned char', 'for (int i = 0; i < 60; i++) d[(i * 11) & 127] = d[(i * 5) & 127] + i;'],
  'halves of a word': ['unsigned short', 'for (int i = 0; i < 110; i++) d[i] = d[i] + i;'],
};
const TYPES = { int: Int32Array, 'unsigned char': Uint8Array, 'unsigned short': Uint16Array };
/** The loop's memory after two calls, as JavaScript runs it. */
const model = (type, body) => {
  const d = TYPES[type].from({ length: N }, (_, i) => i * 37 + 11), f = new Function('d', body.replace(/\bint /g, 'let '));
  f(d); f(d);
  return [...d];
};

/** The bench: the array at the byte address base, the waits drawn from seed, the module told it skew bytes on (one cycle in 2 ** calm without). */
const bench = (base, seed, w, skew = 0) => `module tb;
  reg clk = 0, rst_n = 0, start = 0; wire done; integer i, k, bad = 0, n = 0, calls = 0;
  reg [31:0] x = 32'd${seed}; wire arv, awv, wv, wl, rr, br; wire [63:0] ara, awa; wire [7:0] arl, awl; wire [31:0] wd; wire [3:0] ws;
  reg arr = 0, awr = 0, wr = 0, rv = 0, bv = 0; reg [31:0] rd = 0;
  reg [31:0] m [0:4095];
  reg [63:0] rqa [0:7]; reg [8:0] rqn [0:7]; reg [2:0] rh = 0, rt = 0; reg [8:0] rb = 0;
  reg [63:0] wqa [0:7]; reg [8:0] wqn [0:7]; reg [2:0] wh = 0, wt = 0;
  reg [31:0] fd [0:255]; reg [3:0] fs [0:255]; reg fl [0:255]; reg [7:0] fh = 0, ft = 0; reg [8:0] have = 0;
  reg par = 0, paw = 0, pw = 0; reg [71:0] har = 0, haw = 0; reg [36:0] hw = 0;
  always #5 clk = ~clk;
  f dut(.ap_clk(clk), .ap_rst_n(rst_n), .ap_start(start), .ap_done(done), .d(64'd${base + skew}),
    .m_axi_g_ARVALID(arv), .m_axi_g_ARREADY(arr), .m_axi_g_ARADDR(ara), .m_axi_g_ARLEN(arl), .m_axi_g_RVALID(rv), .m_axi_g_RREADY(rr), .m_axi_g_RDATA(rd), .m_axi_g_RLAST(1'b0), .m_axi_g_RID(1'b0), .m_axi_g_RUSER(1'b0), .m_axi_g_RRESP(2'b0),
    .m_axi_g_AWVALID(awv), .m_axi_g_AWREADY(awr), .m_axi_g_AWADDR(awa), .m_axi_g_AWLEN(awl), .m_axi_g_WVALID(wv), .m_axi_g_WREADY(wr), .m_axi_g_WDATA(wd), .m_axi_g_WSTRB(ws), .m_axi_g_WLAST(wl), .m_axi_g_BVALID(bv), .m_axi_g_BREADY(br), .m_axi_g_BRESP(2'b0), .m_axi_g_BID(1'b0), .m_axi_g_BUSER(1'b0));
  always @(posedge clk) if (rst_n) begin
    // the rules: what waits stays as it is, no burst across a 4 KB page or of more than 16 beats
    if (par && !(arv && {ara, arl} == har)) begin bad = bad + 1; $display("AR moved"); end
    if (paw && !(awv && {awa, awl} == haw)) begin bad = bad + 1; $display("AW moved"); end
    if (pw && !(wv && {wd, ws, wl} == hw)) begin bad = bad + 1; $display("W moved"); end
    par = arv && !arr; paw = awv && !awr; pw = wv && !wr; har = {ara, arl}; haw = {awa, awl}; hw = {wd, ws, wl};
    if (arv && (arl > 15 || ara[11:2] + arl > 1023)) begin bad = bad + 1; $display("AR burst %0d %0d", ara, arl); end
    if (awv && (awl > 15 || awa[11:2] + awl > 1023)) begin bad = bad + 1; $display("AW burst %0d %0d", awa, awl); end
    // what is taken at this edge
    if (arv && arr) begin rqa[rt] = ara; rqn[rt] = arl + 1; rt = rt + 1; end
    if (awv && awr) begin wqa[wt] = awa; wqn[wt] = awl + 1; wt = wt + 1; $display("aw %0d %0d", awa, awl + 1); end
    if (wv && wr) begin fd[ft] = wd; fs[ft] = ws; fl[ft] = wl; ft = ft + 1; end
    if (rv && rr) rv = 0;
    if (bv && br) bv = 0;
    x = x ^ (x << 13); x = x ^ (x >> 17); x = x ^ (x << 5);
    // a beat read: what the memory holds now
    if (!rv && rh != rt && x[1:0] == 0) begin
      rv = 1; rd = m[rqa[rh][13:2] + rb]; rb = rb + 1;
      if (rb == rqn[rh]) begin rb = 0; rh = rh + 1; end
    end
    // a burst written and answered, once all its beats are here, some cycles later
    have = ft - fh;
    if (!bv && wh != wt && have[7:0] >= wqn[wh] && x[6:4] == 0) begin
      for (i = 0; i < wqn[wh]; i = i + 1) begin
        if (fl[fh] != (i == wqn[wh] - 1)) begin bad = bad + 1; $display("WLAST"); end
        for (k = 0; k < 4; k = k + 1) if (fs[fh][k]) m[wqa[wh][13:2] + i][8 * k +: 8] = fd[fh][8 * k +: 8];
        fh = fh + 1;
      end
      wh = wh + 1; bv = 1;
    end
    arr <= #1 x[9:8] == 0; awr <= #1 x[12:10] == 0; wr <= #1 x[14:13] == 0;
  end
  initial begin
    for (i = 0; i < 4096; i = i + 1) m[i] = 32'hdeadbeef;
    for (i = 0; i < ${N}; i = i + 1) begin k = ${base} + i * ${w / 8}; m[k >> 2][8 * (k & 3) +: ${w}] = i * 37 + 11; end
    #22 rst_n = 1; @(posedge clk); #1 start = 1;
    while (calls < 2 && n < 12000) begin @(posedge clk); n = n + 1; if (done) calls = calls + 1; #1 if (calls == 2) start = 0; end
    repeat (40) @(posedge clk);
    // (done only once every write is answered)
    $display("calls %0d bad %0d left %0d", calls, bad, (wh != wt) + (fh != ft));
    $display("around %h %h", m[${base / 4 - 1}], m[${base / 4 + (N * w) / 32}]);
    for (i = 0; i < ${N}; i = i + 1) begin k = ${base} + i * ${w / 8}; $display("m %0d", m[k >> 2][8 * (k & 3) +: ${w}]); end
    $finish;
  end
endmodule`;

for (const [name, type, body] of [...Object.entries(LOOPS).map(([n, b]) => [n, 'int', b]), ...Object.entries(NARROW).map(([n, b]) => [n, ...b])]) test(`#10350 the master over a bus that makes it wait at random, bursts at a 4 KB boundary: ${name}`, () => {
  const want = model(type, body), w = 8 * TYPES[type].BYTES_PER_ELEMENT;
  for (const lang of ['vhdl', 'verilog']) {
    const g = cToHdl(`void f(${type} *d) {\n#pragma HLS INTERFACE m_axi port=d depth=${N} bundle=g offset=direct\n  ${body}\n}\n`, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual(g.diagnostics.filter((d) => d.severity === 'error'), []);
    let met = 0;
    // (the first burst of 16 beats ends at the boundary, a beat short of it, a beat past it; the boundary far)
    for (const base of [8192 - 64, 8192 - 68, 8192 - 60, 4096]) for (const seed of [7, 1234567]) {
      const r = simulate([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: g.hdl }, { path: 'tb.v', text: bench(base, seed, w) }], 'tb', { until: 1e9 });
      assert.deepEqual(r.errors, [], lang);
      const log = r.sim.log.map((e) => String(e.text).trim()), what = `${lang}, at ${base}, seed ${seed}`;
      assert.deepEqual(log.filter((l) => !/^(m|aw) |^simulation finished/.test(l)), ['calls 2 bad 0 left 0', 'around deadbeef deadbeef'], what);
      assert.deepEqual(log.filter((l) => l.startsWith('m ')), want.map((v) => `m ${v >>> 0}`), what);
      met += log.filter((l) => l.startsWith('aw ')).filter((l) => { const [, a, n] = l.split(' ').map(Number); return n > 1 && (a + 4 * n) % 4096 === 0; }).length;
    }
    if (name === 'a full ring that wraps') assert.ok(met >= 6, `${lang}: bursts of several beats that end at the boundary, ${met}`);
  }
});

test('#2454 an address that is not a multiple of its element\'s size: the module reads and writes the elements at the multiple below it', () => {
  const [type, body] = NARROW['halves of a word'], want = model(type, body);
  for (const lang of ['vhdl', 'verilog']) {
    const g = cToHdl(`void f(${type} *d) {\n#pragma HLS INTERFACE m_axi port=d depth=${N} bundle=g offset=direct\n  ${body}\n}\n`, { file: 'a.cpp', top: 'f', lang });
    for (const skew of [0, 1]) {
      const r = simulate([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: g.hdl }, { path: 'tb.v', text: bench(4096, 7, 16, skew) }], 'tb', { until: 1e9 });
      assert.deepEqual(r.errors, [], lang);
      const log = r.sim.log.map((e) => String(e.text).trim());
      assert.deepEqual(log.filter((l) => l.startsWith('calls')), ['calls 2 bad 0 left 0'], `${lang} ${skew}`);
      assert.deepEqual(log.filter((l) => l.startsWith('m ')), want.map((v) => `m ${v >>> 0}`), `${lang} ${skew}`);
    }
  }
});
