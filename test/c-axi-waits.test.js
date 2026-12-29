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

/** The bench: the array, count elements of w bits, at the byte address base, on a bus of bus bits, the waits drawn from seed, the module told it skew bytes on (one cycle in 2 ** calm without). */
const bench = (base, seed, w, skew = 0, bus = 32, count = N) => { const B = bus / 8, E = w / 8, end = base + count * E; return `module tb;
  reg clk = 0, rst_n = 0, start = 0; wire done; integer i, k, bad = 0, n = 0, calls = 0;
  reg [31:0] x = 32'd${seed}; wire arv, awv, wv, wl, rr, br; wire [63:0] ara, awa; wire [7:0] arl, awl; wire [${bus - 1}:0] wd; wire [${B - 1}:0] ws;
  reg arr = 0, awr = 0, wr = 0, rv = 0, bv = 0; reg [${bus - 1}:0] rd = 0;
  reg [7:0] m [0:16383]; integer out = 0; reg [31:0] x0;
  reg [63:0] rqa [0:7]; reg [8:0] rqn [0:7]; reg [2:0] rh = 0, rt = 0; reg [8:0] rb = 0;
  reg [63:0] wqa [0:7]; reg [8:0] wqn [0:7]; reg [2:0] wh = 0, wt = 0;
  reg [${bus - 1}:0] fd [0:255]; reg [${B - 1}:0] fs [0:255]; reg fl [0:255]; reg [7:0] fh = 0, ft = 0; reg [8:0] have = 0;
  reg par = 0, paw = 0, pw = 0; reg [71:0] har = 0, haw = 0; reg [${bus + B}:0] hw = 0;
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
    if (arv && (arl > 15 || ara[11:0] / ${B} + arl > ${4096 / B - 1})) begin bad = bad + 1; $display("AR burst %0d %0d", ara, arl); end
    if (awv && (awl > 15 || awa[11:0] / ${B} + awl > ${4096 / B - 1})) begin bad = bad + 1; $display("AW burst %0d %0d", awa, awl); end
    // what is taken at this edge
    if (arv && arr) begin rqa[rt] = ara; rqn[rt] = arl + 1; rt = rt + 1; end
    if (awv && awr) begin wqa[wt] = awa; wqn[wt] = awl + 1; wt = wt + 1; $display("aw %0d %0d", awa, awl + 1); end
    if (wv && wr) begin fd[ft] = wd; fs[ft] = ws; fl[ft] = wl; ft = ft + 1; end
    if (rv && rr) rv = 0;
    if (bv && br) bv = 0;
    x = x ^ (x << 13); x = x ^ (x >> 17); x = x ^ (x << 5);
    // a beat read: what the memory holds now
    if (!rv && rh != rt && x[1:0] == 0) begin
      rv = 1; for (k = 0; k < ${B}; k = k + 1) rd[8 * k +: 8] = m[(rqa[rh][13:0] / ${B} + rb) * ${B} + k]; rb = rb + 1;
      if (rb == rqn[rh]) begin rb = 0; rh = rh + 1; end
    end
    // a burst written and answered, once all its beats are here, some cycles later
    have = ft - fh;
    if (!bv && wh != wt && have[7:0] >= wqn[wh] && x[6:4] == 0) begin
      for (i = 0; i < wqn[wh]; i = i + 1) begin
        if (fl[fh] != (i == wqn[wh] - 1)) begin bad = bad + 1; $display("WLAST"); end
        for (k = 0; k < ${B}; k = k + 1) if (fs[fh][k]) m[(wqa[wh][13:0] / ${B} + i) * ${B} + k] = fd[fh][8 * k +: 8];
        fh = fh + 1;
      end
      wh = wh + 1; bv = 1;
    end
    arr <= #1 x[9:8] == 0; awr <= #1 x[12:10] == 0; wr <= #1 x[14:13] == 0;
  end
  initial begin
    for (i = 0; i < 16384; i = i + 1) m[i] = 8'ha5;
    for (i = 0; i < ${count}; i = i + 1) begin x0 = i * 37 + 11; for (k = 0; k < ${E}; k = k + 1) m[${base} + i * ${E} + k] = x0[8 * k +: 8]; end
    #22 rst_n = 1; @(posedge clk); #1 start = 1;
    while (calls < 2 && n < 12000) begin @(posedge clk); n = n + 1; if (done) calls = calls + 1; #1 if (calls == 2) start = 0; end
    repeat (40) @(posedge clk);
    // (done only once every write is answered)
    $display("calls %0d bad %0d left %0d", calls, bad, (wh != wt) + (fh != ft));
    for (i = 0; i < 16384; i = i + 1) if ((i < ${base} || i >= ${end}) && m[i] !== 8'ha5) out = out + 1;
    $display("outside %0d", out);
    for (i = 0; i < ${count}; i = i + 1) begin x0 = 0; for (k = 0; k < ${E}; k = k + 1) x0[8 * k +: 8] = m[${base} + i * ${E} + k]; $display("m %0d", x0); end
    $finish;
  end
endmodule`; };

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
      assert.deepEqual(log.filter((l) => !/^(m|aw) |^simulation finished/.test(l)), ['calls 2 bad 0 left 0', 'outside 0'], what);
      assert.deepEqual(log.filter((l) => l.startsWith('m ')), want.map((v) => `m ${v >>> 0}`), what);
      met += log.filter((l) => l.startsWith('aw ')).filter((l) => { const [, a, n] = l.split(' ').map(Number); return n > 1 && (a + 4 * n) % 4096 === 0; }).length;
    }
    if (name === 'a full ring that wraps') assert.ok(met >= 6, `${lang}: bursts of several beats that end at the boundary, ${met}`);
  }
});

// (#10828) structs whose size is no power of 2 bytes, a word that lies in one beat of the bus or in two: the array at any multiple of a
// member's size, not of a beat's, so that a struct meets the 4 KB boundary, its two beats in two bursts
const STRUCTS = {
  'three int': ['int', 3, 128], 'three short': ['unsigned short', 3, 64], 'three bytes': ['unsigned char', 3, 32], 'five int': ['int', 5, 256],
};
const M = ['x', 'y', 'z', 'u', 'v'], AT = 'd[(i * 7) & 15]', FROM = 'd[(i * 5) & 15]';
const each = (n, f) => M.slice(0, n).map((m, j) => f(m, j)).join(' ');
const OVER = {
  written: (n) => `for (int i = 0; i < 20; i++) { ${each(n, (m, j) => `d[i].${m} = i * ${j + 3} + ${j};`)} }`,
  'in place, and a struct still in the ring read': (n) => `for (int i = 2; i < 20; i++) { ${each(n, (m, j) => `d[i].${m} = d[i - 2].${m} + ${j + 1};`)} }`,
  'backwards, a member alone written': (n) => `for (int i = 19; i >= 0; i--) d[i].y = d[i].x + d[i].${M[n - 1]};`,
  'any struct': (n) => `for (int i = 0; i < 24; i++) { ${each(n, (m, j) => `${AT}.${m} = ${FROM}.${m} + ${j + 1};`)} }`,
};
const II = { 'in place, and a struct still in the ring read': (n) => 3 * n, 'backwards, a member alone written': () => 2, 'any struct': (n) => 3 * n };
for (const [what, [type, n, bus]] of Object.entries(STRUCTS)) for (const [name, made] of Object.entries(OVER)) test(`#10828 structs of ${what} over a bus that makes it wait at random, from any address, over a 4 KB boundary: ${name}`, () => {
  const body = made(n), K = 20, size = TYPES[type].BYTES_PER_ELEMENT;
  const flat = TYPES[type].from({ length: K * n }, (_, i) => i * 37 + 11), d = Array.from({ length: K }, (_, i) => Object.defineProperties({}, Object.fromEntries(M.slice(0, n).map((m, j) => [m, { get: () => flat[i * n + j], set: (v) => { flat[i * n + j] = v; } }]))));
  const f = new Function('d', body.replace(/\bint /g, 'let ')); f(d); f(d);
  for (const lang of ['vhdl', 'verilog']) {
    const g = cToHdl(`struct S { ${type} ${M.slice(0, n).join(', ')}; };\nvoid f(S *d) {\n#pragma HLS INTERFACE m_axi port=d depth=${K} bundle=g offset=direct\n  ${body}\n}\n`, { file: 'a.cpp', top: 'f', lang });
    // (three cycles a member written, as of a struct of a power of 2 bytes)
    assert.deepEqual(g.diagnostics.map((x) => x.message), II[name] ? [`this loop is pipelined automatically, as Vitis HLS does (II=1): II=${II[name](n)} made (it accesses a memory, an access a state); #pragma HLS PIPELINE off in it turns that off`] : [], lang);
    assert.deepEqual(g.axi.buses.map((b) => [b.w, b.clients.map((c) => c.bytes)]), [[bus, [n * size]]]);
    for (const [base, seed] of [[8192 - n * size * 5, 7], [8192 - n * size * 5 - size, 99], [8192 - n * size * 5 + size, 1234567], [8192 - 2 * size, 5], [4096 + size, 31]]) {
      const r = simulate([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: g.hdl }, { path: 'tb.v', text: bench(base, seed, 8 * size, 0, bus, K * n) }], 'tb', { until: 1e9 });
      assert.deepEqual(r.errors, [], lang);
      const log = r.sim.log.map((e) => String(e.text).trim()), said = `${lang}, at ${base}, seed ${seed}`;
      assert.deepEqual(log.filter((l) => !/^(m|aw) |^simulation finished/.test(l)), ['calls 2 bad 0 left 0', 'outside 0'], said);
      assert.deepEqual(log.filter((l) => l.startsWith('m ')), [...flat].map((v) => `m ${v >>> 0}`), said);
    }
  }
});

test('#10828 a member alone written in structs with padding, in two beats of the bus: its neighbours as they were, the padding of a struct not written too; that of the one written 0', () => {
  // (12 bytes: a at 0, b at 4, c at 8, the bytes 2, 3, 10 and 11 padding, whose value C leaves unspecified once a member is written: 0; the memory
  // compared byte by byte, the padding's too)
  for (const [m, at, size] of [['a', 0, 2], ['b', 4, 4], ['c', 8, 2]]) for (const turn of ['i', '(i * 7) & 15']) {
    const K = 16, want = Uint8Array.from({ length: 12 * K }, (_, i) => i * 37 + 11);
    for (let i = 0; i < K; i++) if (i % 3 !== 2) {
      const o = 12 * (turn === 'i' ? i : (i * 7) & 15);
      for (let k = 0; k < size; k++) want[o + at + k] = (i * 1001 + 5) >> (8 * k);
      for (const k of [2, 3, 10, 11]) want[o + k] = 0;
    }
    for (const lang of ['vhdl', 'verilog']) {
      const g = cToHdl(`struct S { short a; int b; short c; };\nvoid f(S *d) {\n#pragma HLS INTERFACE m_axi port=d depth=${K} bundle=g offset=direct\n  for (int i = 0; i < ${K}; i++) if (i % 3 != 2) d[${turn}].${m} = i * 1001 + 5;\n}\n`, { file: 'a.cpp', top: 'f', lang });
      assert.deepEqual(g.diagnostics.map((x) => x.message), [`this loop is pipelined automatically, as Vitis HLS does (II=1): II=5 made (it accesses a memory in a branch, an access a state); #pragma HLS PIPELINE off in it turns that off`]);
      for (const [base, seed] of [[8192 - 60, 7], [8192 - 56, 99], [8192 - 52, 5], [4096, 31]]) {
        const r = simulate([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: g.hdl }, { path: 'tb.v', text: bench(base, seed, 8, 0, 128, 12 * K) }], 'tb', { until: 1e9 });
        assert.deepEqual(r.errors, [], lang);
        const log = r.sim.log.map((e) => String(e.text).trim()), said = `${m} of d[${turn}], ${lang}, at ${base}, seed ${seed}`;
        assert.deepEqual(log.filter((l) => !/^(m|aw) |^simulation finished/.test(l)), ['calls 2 bad 0 left 0', 'outside 0'], said);
        assert.deepEqual(log.filter((l) => l.startsWith('m ')), [...want].map((v) => `m ${v}`), said);
      }
    }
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
