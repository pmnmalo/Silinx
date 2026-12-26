// Test helper (not a test file): the Spartan-6's implemented design simulated against its netlist (#7512), as
// fpga-sim.js does for the Spartan-3E, without ISE.
//
//   netlistSimS6(nl)    the Yosys netlist (src/fpga/netlist.js) as its cells work: LUT1 .. LUT6, INV, MUXF7 / MUXF8,
//                       CARRY4, the FD* / LD* flip-flops and latches, IBUF / OBUF / OBUFT / IOBUF / BUFG, the distributed RAMs
//                       (RAM32X1S … RAM256X1S, RAM32X1D … RAM128X1D, RAM32M, RAM64M) and shift registers (SRL16, SRL16E,
//                       SRLC16E, SRLC32E), the block RAMs (RAMB16BWER, RAMB8BWER) and DSP48A1s (fpga-sim-s6-hard.js)
//   xdlSimS6(design)    the routed design (src/xdl.js parseXdl of open/routed.xdl): each SLICEX / SLICEL / SLICEM as UG384
//                       describes its elements (a SLICEM's LUTs as RAMs and shift registers too, slicemMem), its block RAMs
//                       and DSP48A1s (their settings read back from the XDL, fpga-sim-s6-hard.js), read from its configuration strings, and the nets of its site pins; the
//                       IOBs (a port bit by its PAD) and BUFGs; the routing's own sites (route-throughs, TIEOFFs) left out
//   compareS6(nl, design, { cycles, starts, seed, clock })   first the site pins a setting reads that no net drives
//                       (the carry's DI or a flip-flop's D from AX … DX, a wide multiplexer's select, CE, SR, CLK): a
//                       difference of its own; then both run on the same random inputs, from their
//                       configuration's state and from random states set alike in both: every flip-flop (by its netlist
//                       cell's name, which the XDL's configuration carries) and every output compared at each step
//
// Both: step({ port bit: 0 | 1 }) applies the inputs and settles (a flip-flop takes its D on its clock's rising edge,
// found by comparing the clock with its value at the step before); out() -> { port bit: 0 | 1 | 'z' }; ffs() -> { cell:
// q }; setFfs({ cell: q }). A bidirectional port is an input and an output of both: what it reads is the step's input, driven
// from outside, what out() gives is what the design drives, 'z' with its enable off (#10755). A cell or a setting neither models is refused (NotModelled), never simulated as something else.
//
// The wide multiplexers as ISE places them (#7491): F7AMUX = AX ? A : B, F7BMUX = CX ? C : D, F8MUX = BX ? F7AMUX :
// F7BMUX (select 1 the lower LUT, as ISE puts a RAM128X1S's and a RAM256X1S's halves, research/s6/measured/mem.json:
// fpga-sim-s6.test.js checks the two agree).
import { evalLut } from '../src/xdl.js';
import { paramBits, paramInt } from '../src/fpga/netlist.js';
import { hardModel, netlistParam, xdlParam } from './fpga-sim-s6-hard.js';

export class NotModelled extends Error {}

const POS = ['A', 'B', 'C', 'D'];

// ------------------------------------------------------------------ the netlist
export function netlistSimS6(nl) {
  const v = new Array(nl.nets.length).fill(0);
  v[1] = 1;
  const inPorts = new Map(), outPorts = new Map();
  for (const p of nl.ports) for (const b of p.bits) (p.dir === 'out' ? outPorts : inPorts).set(b.name, b.net);
  // a bidirectional port's driver: port bit -> its OBUF, OBUFT or IOBUF
  const padOf = c => (c.type === 'IOBUF' ? c.pins.IO : /^OBUFT?$/.test(c.type) ? c.pins.O : undefined), inouts = new Set(nl.ports.filter(p => p.dir === 'inout').flatMap(p => p.bits.map(b => b.net)));
  const onPad = new Map(nl.cells.filter(c => inouts.has(padOf(c))).map(c => [padOf(c), c])), drivers = new Map([...inPorts].filter(([, n]) => onPad.has(n)).map(([k, n]) => [k, onPad.get(n)]));
  const ffs = [];
  for (const c of nl.cells) {
    const m = /^(FDRE|FDSE|FDCE|FDPE|LDCE|LDPE)(_1)?$/.exec(c.type);
    if (m) { ffs.push({ c, kind: m[1], neg: !!m[2], q: paramBits(c.params.INIT)?.[0] ?? (/^(FDSE|FDPE|LDPE)$/.test(m[1]) ? 1 : 0), prev: null }); continue; }
    if (!/^(LUT[1-6]|INV|MUXF[78]|CARRY4|IBUF|IBUFG|OBUF|OBUFT|IOBUF|BUFG)$/.test(c.type) && !MEM_CELL.test(c.type) && !HARD_CELL.test(c.type)) throw new NotModelled(`the netlist's ${c.type} ${c.name}`);
  }
  const p = (c, k) => v[c.pins[k]] ?? 0;
  const mems = nl.cells.filter(c => MEM_CELL.test(c.type)).map(c => netlistMem(c, p));
  // (the block RAMs and DSP48A1s: fpga-sim-s6-hard.js's model, on the cell's parameters and its pins NAME<i>)
  const busPin = (c, name, i) => (i === null || i === undefined ? name : c.pins[`${name}<${i}>`] !== undefined ? `${name}<${i}>` : i === 0 ? name : `${name}<${i}>`);
  const hards = nl.cells.filter(c => HARD_CELL.test(c.type)).map(c => ({ c, m: hardModel(c.type, netlistParam(c), (name, i) => p(c, busPin(c, name, i)), NotModelled) }));
  const inv = (c, k) => p(c, k) ^ paramInt(c.params[`IS_${k}_INVERTED`]);
  const comb = () => {
    for (let it = 0; it < 500; it++) {
      let changed = false;
      const put = (n, x) => { if (n !== undefined && n > 1 && v[n] !== x) { v[n] = x; changed = true; } };
      for (const f of ffs) put(f.c.pins.Q, f.q);
      for (const c of nl.cells) {
        const k = /^LUT(\d)$/.exec(c.type);
        if (k) { const bits = paramBits(c.params.INIT) || []; let i = 0; for (let j = 0; j < +k[1]; j++) i |= p(c, `I${j}`) << j; put(c.pins.O, bits[i] || 0); }
        else if (c.type === 'INV') put(c.pins.O, 1 - p(c, 'I'));
        else if (/^MUXF[78]$/.test(c.type)) put(c.pins.O, p(c, 'S') ? p(c, 'I1') : p(c, 'I0'));
        else if (c.type === 'IOBUF') put(c.pins.O, p(c, 'IO'));
        else if (onPad.get(padOf(c)) === c) continue;
        else if (/^(IBUF|IBUFG|OBUF|BUFG)$/.test(c.type)) put(c.pins.O, p(c, 'I'));
        else if (c.type === 'OBUFT') put(c.pins.O, p(c, 'T') ? 'z' : p(c, 'I'));
        else if (MEM_CELL.test(c.type)) continue;
        else if (c.type === 'CARRY4') {
          // (the CARRY4's carry in: CI or CYINIT, the other one tied low)
          let ci = p(c, 'CI') | p(c, 'CYINIT');
          for (let j = 0; j < 4; j++) {
            const s = p(c, `S<${j}>`);
            put(c.pins[`O<${j}>`], s ^ ci);
            ci = s ? ci : p(c, `DI<${j}>`);
            put(c.pins[`CO<${j}>`], ci);
          }
        }
      }
      for (const m of mems) m.read(put);
      for (const h of hards) h.m.read((name, i, x) => put(h.c.pins[busPin(h.c, name, i)], x));
      if (changed) continue;
      for (const f of ffs) if (f.kind[0] === 'L') {
        const c = f.c, g = inv(c, 'G') ^ (f.neg ? 1 : 0), ge = c.pins.GE === undefined ? 1 : inv(c, 'GE');
        const q = f.kind === 'LDCE' && inv(c, 'CLR') ? 0 : f.kind === 'LDPE' && inv(c, 'PRE') ? 1 : g && ge ? p(c, 'D') : f.q;
        if (q !== f.q) { f.q = q; changed = true; }
      }
      if (!changed) return;
    }
    throw new Error('netlistSimS6: a combinational loop');
  };
  const edge = () => {
    const next = [], writes = [...mems.map(m => m.edge()), ...hards.map(h => h.m.edge())];
    for (const f of ffs) if (f.kind[0] === 'F') {
      const c = f.c, clk = inv(c, 'C') ^ (f.neg ? 1 : 0), rise = f.prev === 0 && clk === 1;
      f.prev = clk;
      let q = f.q;
      if (f.kind === 'FDCE' && inv(c, 'CLR')) q = 0;
      else if (f.kind === 'FDPE' && inv(c, 'PRE')) q = 1;
      else if (rise) {
        if (f.kind === 'FDRE' && inv(c, 'R')) q = 0;
        else if (f.kind === 'FDSE' && inv(c, 'S')) q = 1;
        else if (c.pins.CE === undefined || inv(c, 'CE')) q = p(c, 'D');
      }
      next.push([f, q]);
    }
    let changed = false;
    for (const [f, q] of next) if (f.q !== q) { f.q = q; changed = true; }
    for (const w of writes) if (w()) changed = true;
    return changed;
  };
  return {
    step(inputs) {
      for (const [k, x] of Object.entries(inputs)) if (inPorts.has(k)) v[inPorts.get(k)] = x;
      comb();
      for (let r = 0; r < 4 && edge(); r++) comb();
    },
    out() { return Object.fromEntries([...[...outPorts].map(([k, n]) => [k, v[n] ?? 0]), ...[...drivers].map(([k, c]) => [k, c.type !== 'OBUF' && p(c, 'T') ? 'z' : p(c, 'I')])]); },
    ffs() { return Object.fromEntries(ffs.map(f => [f.c.name, f.q])); },
    net: n => v[n],
    // (the flip-flops with no initial value, Yosys's INIT x: whatever the implementation starts them at is right)
    noInit: ffs.filter(f => /x/i.test(String(f.c.params.INIT ?? 'x'))).map(f => f.c.name),
    setFfs(state) { for (const f of ffs) if (f.c.name in state) f.q = state[f.c.name]; comb(); },
  };
}

// the distributed RAMs and shift registers (UNISIM's models): a RAMnX1S / D, RAM32M (two bits a word, INIT_x's bits 2a and
// 2a + 1), RAM64M (written at ADDRD, each port read at its own address); an SRL16 / SRL16E / SRLC16E / SRLC32E shifting D in
// at address 0 on its clock's rising edge (with CE), Q the stage at A, Q15 / Q31 the last
const MEM_CELL = /^(RAM(32|64|128|256)X1[SD]|RAM32M|RAM64M|SRL16E?|SRLC16E|SRLC32E)$/;
const HARD_CELL = /^(RAMB16BWER|RAMB8BWER|DSP48A1)$/;
const initBits = (x, n) => { const b = paramBits(x) || []; return Array.from({ length: n }, (_, i) => b[i] || 0); };
function netlistMem(c, p) {
  // (an address bit by its pin's two spellings: A3, A<3>)
  const bit = (pfx, i) => (c.pins[`${pfx}${i}`] !== undefined ? p(c, `${pfx}${i}`) : p(c, `${pfx}<${i}>`));
  const addr = (pfx, k) => { let a = 0; for (let i = 0; i < k; i++) a |= bit(pfx, i) << i; return a; };
  const clkPin = c.pins.WCLK !== undefined ? 'WCLK' : 'CLK', inv = paramInt(c.params[`IS_${clkPin}_INVERTED`]);
  let prev = null;
  const rise = () => { const clk = p(c, clkPin) ^ inv, r = prev === 0 && clk === 1; prev = clk; return r; };
  let m;
  if ((m = /^RAM(\d+)X1([SD])$/.exec(c.type))) {
    const n = +m[1], k = Math.log2(n), mem = initBits(c.params.INIT, n);
    return {
      read(put) { put(c.pins[m[2] === 'S' ? 'O' : 'SPO'], mem[addr('A', k)]); if (m[2] === 'D') put(c.pins.DPO, mem[addr('DPRA', k)]); },
      edge() { const r = rise(), a = addr('A', k), d = p(c, 'D'), we = p(c, 'WE'); return () => (r && we && mem[a] !== d ? ((mem[a] = d), true) : false); },
    };
  }
  if (c.type === 'RAM32M' || c.type === 'RAM64M') {
    const w = c.type === 'RAM32M' ? 2 : 1, k = c.type === 'RAM32M' ? 5 : 6, mem = Object.fromEntries(POS.map(x => [x, initBits(c.params[`INIT_${x}`], 64)]));
    const pin = (base, x, j) => (w === 1 ? `${base}${x}` : `${base}${x}<${j}>`);
    return {
      read(put) { for (const x of POS) { const a = addr(`ADDR${x}`, k); for (let j = 0; j < w; j++) put(c.pins[pin('DO', x, j)], mem[x][a * w + j]); } },
      edge() {
        const r = rise(), a = addr('ADDRD', k), we = p(c, 'WE');
        const d = POS.map(x => Array.from({ length: w }, (_, j) => (c.pins[pin('DI', x, j)] === undefined ? 0 : p(c, pin('DI', x, j)))));
        return () => { if (!r || !we) return false; let ch = false; POS.forEach((x, i) => d[i].forEach((b, j) => { if (mem[x][a * w + j] !== b) { mem[x][a * w + j] = b; ch = true; } })); return ch; };
      },
    };
  }
  const n = c.type === 'SRLC32E' ? 32 : 16, k = Math.log2(n), mem = initBits(c.params.INIT, n);
  return {
    read(put) { put(c.pins.Q, mem[addr('A', k)]); put(c.pins[n === 32 ? 'Q31' : 'Q15'], mem[n - 1]); },
    edge() {
      const r = rise(), d = p(c, 'D'), ce = c.pins.CE === undefined ? 1 : p(c, 'CE');
      return () => { if (!r || !ce) return false; mem.unshift(d); mem.length = n; return true; };
    },
  };
}

// ------------------------------------------------------------------ the routed design
// the sites the routing uses as route-throughs or constant sources: no logic of the design's
const ROUTING_ONLY = inst => inst.cfg.some(c => c.attr === '_NO_USER_LOGIC');

export function xdlSimS6(design) {
  const v = [];
  const netOf = new Map();   // `${inst}\0${pin}` -> net index
  const key = (i, pin) => `${i}\0${pin}`;
  design.nets.forEach((n, k) => {
    v.push(n.type === 'vcc' ? 1 : 0);
    for (const q of [...n.outpins, ...n.inpins]) netOf.set(key(q.inst, q.pin), k);
  });
  const konst = new Set(design.nets.flatMap((n, k) => (n.type === 'vcc' || n.type === 'gnd' ? [k] : [])));
  const inPorts = new Map(), outPorts = new Map();   // port bit -> net (an output: [net, tristate net])
  const slices = [], bufgs = [], hards = [];
  for (const inst of design.insts) {
    if (ROUTING_ONLY(inst)) continue;
    const cfg = new Map(inst.cfg.map(c => [c.attr, c]));
    const val = a => cfg.get(a)?.value ?? '#OFF';
    if (inst.type === 'IOB') {
      const pad = cfg.get('PAD')?.name;
      if (!pad) throw new NotModelled(`the IOB ${inst.name} without a PAD`);
      if (val('IMUX') === 'I' || cfg.has('INBUF')) inPorts.set(pad, netOf.get(key(inst.name, 'I')));
      if (cfg.has('OUTBUF')) outPorts.set(pad, [netOf.get(key(inst.name, 'O')), val('TUSED') === '#OFF' ? null : netOf.get(key(inst.name, 'T'))]);
    } else if (inst.type === 'BUFG' || inst.type === 'BUFGMUX') bufgs.push({ i: netOf.get(key(inst.name, 'I0')), o: netOf.get(key(inst.name, 'O')) });
    else if (/^SLICE[XLM]$/.test(inst.type)) slices.push(sliceModel(inst, cfg, val, pin => netOf.get(key(inst.name, pin))));
    else if (HARD_CELL.test(inst.type)) {
      // (its site pins NAMEi, NAME for a scalar)
      const sp = (name, i) => netOf.get(key(inst.name, i === null || i === undefined ? name : `${name}${i}`));
      hards.push({ sp, m: hardModel(inst.type, xdlParam(cfg), (name, i) => { const n = sp(name, i); return n === undefined ? 0 : v[n]; }, NotModelled) });
    }
    else throw new NotModelled(`the ${inst.type} ${inst.name}`);
  }
  const get = n => (n === undefined ? undefined : v[n]);
  const comb = () => {
    for (let it = 0; it < 500; it++) {
      let changed = false;
      const put = (n, x) => { if (n !== undefined && !konst.has(n) && v[n] !== x) { v[n] = x; changed = true; } };
      for (const b of bufgs) put(b.o, get(b.i) ?? 0);
      for (const s of slices) s.comb(get, put);
      for (const h of hards) h.m.read((name, i, x) => put(h.sp(name, i), x));
      if (changed) continue;
      for (const s of slices) if (s.latches(get)) changed = true;
      if (!changed) return;
    }
    throw new Error('xdlSimS6: a combinational loop');
  };
  return {
    undriven: slices.flatMap(s => s.undriven),
    pin: (inst, p) => v[netOf.get(key(inst, p))],
    step(inputs) {
      for (const [k, x] of Object.entries(inputs)) if (inPorts.has(k) && inPorts.get(k) !== undefined) v[inPorts.get(k)] = x;
      comb();
      for (let r = 0; r < 4; r++) {
        const next = slices.map(s => s.edge(get)), hn = hards.map(h => h.m.edge());
        const ch = slices.map((s, k) => s.apply(next[k])).some(Boolean);
        if (!hn.map(f => f()).some(Boolean) && !ch) break;
        comb();
      }
    },
    out() { return Object.fromEntries([...outPorts].map(([k, [n, t]]) => [k, t != null && get(t) ? 'z' : get(n) ?? 0])); },
    ffs() { return Object.assign({}, ...slices.map(s => s.ffs())); },
    setFfs(state) { for (const s of slices) s.setFfs(state); comb(); },
  };
}

// a slice: its LUTs, carry, wide multiplexers, output and storage element multiplexers, flip-flops and latches (UG384)
function sliceModel(inst, cfg, val, netOfPin) {
  const at = pin => netOfPin(pin);
  const mem = slicemMem(inst, val, at);
  const lut = (p, k) => { const s = val(`${p}${k}LUT`); return s === '#OFF' ? null : s.replace(/^#LUT:/, ''); };
  const carry = cfg.has('CARRY4');
  // a storage element: its D's multiplexer, its kind, its value at configuration and on SR (SRINIT)
  const elems = [];
  for (const p of POS) for (const five of [false, true]) {
    const at5 = five ? `${p}5FF` : `${p}FF`;
    if (!cfg.has(at5) || val(at5) === '#OFF') continue;
    // (a 5FF is a flip-flop, its value empty in the XDL; its D O5 (IN_A) unless its A5FFMUX says IN_B, Silinx's map's O5
    // only, #1143; a FF as a gate, ISE's AND2L / OR2L: DI & ~SR, DI | SR, no state)
    const kind = five ? '#FF' : val(at5);
    if (!/^#(FF|LATCH|AND2L|OR2L)$/.test(kind)) throw new NotModelled(`the slice ${inst.name}'s ${at5} ${kind}`);
    const init = val(five ? `${p}5FFSRINIT` : `${p}FFSRINIT`) === 'SRINIT1' ? 1 : 0;
    const mux = five ? (val(`${p}5FFMUX`) === 'IN_B' ? 'IN_B' : 'IN_A') : val(`${p}FFMUX`);
    elems.push({ p, five, name: cfg.get(at5).name, latch: kind === '#LATCH', gate: /^#(AND2L|OR2L)$/.test(kind) ? kind.slice(1, 3) : null, mux, init, q: init, prev: null });
  }
  const clkInv = val('CLKINV') === 'CLK_B' ? 1 : 0, ceUsed = val('CEUSED') !== '#OFF', srUsed = val('SRUSED') !== '#OFF';
  const sync = val('SYNC_ATTR') !== 'ASYNC';
  // the site pins a setting reads that no net drives (what the silicon reads there is not this model's to guess, #7512)
  const undriven = [];
  const needs = (pin, why) => { if (at(pin) === undefined && !undriven.some(u => u.pin === pin)) undriven.push({ inst: inst.name, pin, why }); };
  for (const p of POS) {
    if (carry && val(`${p}CY0`) === `${p}X`) needs(`${p}X`, `${p}CY0`);
    for (const e of elems.filter(x => x.p === p)) if (/^[A-D]X$|^IN_B$/.test(e.mux)) needs(`${p}X`, e.five ? `${p}5FFMUX` : `${p}FFMUX`);
  }
  if (carry && val('PRECYINIT') === 'AX') needs('AX', 'PRECYINIT');
  if (cfg.has('F7AMUX')) needs('AX', 'F7AMUX');
  if (cfg.has('F7BMUX')) needs('CX', 'F7BMUX');
  if (cfg.has('F8MUX')) needs('BX', 'F8MUX');
  if (elems.some(e => !e.gate)) needs('CLK', 'the storage elements');
  if (ceUsed) needs('CE', 'CEUSED');
  if (srUsed) needs('SR', 'SRUSED');
  for (const [pin, why] of mem.reads) needs(pin, why);
  let w = {};   // the settled values inside the slice (comb's), which the edges read
  const inputs = get => {
    const pin = name => { const n = at(name); return n === undefined ? undefined : get(n); };
    // (an unconnected LUT input reads 1, as the LUT's unused inputs)
    const lin = p => Object.fromEntries([1, 2, 3, 4, 5, 6].map(k => [`A${k}`, pin(`${p}${k}`) ?? 1]));
    return { pin, lin };
  };
  const compute = get => {
    const { pin, lin } = inputs(get), o = {};
    for (const p of POS) {
      const l = lin(p), e6 = lut(p, 6), e5 = lut(p, 5);
      if (mem.has(p)) Object.assign(o, mem.read(p, l));
      else {
        o[`${p}O6`] = e6 === null ? 0 : evalLut(e6, l);
        o[`${p}O5`] = e5 === null ? 0 : evalLut(e5, l);
      }
      o[`${p}X`] = pin(`${p}X`) ?? 0;
    }
    if (carry) {
      const pre = val('PRECYINIT');
      let ci = pre === '0' ? 0 : pre === '1' ? 1 : pre === 'AX' ? o.AX : pin('CIN') ?? 0;
      for (const p of POS) {
        const s = o[`${p}O6`], cy0 = val(`${p}CY0`), di = cy0 === 'O5' ? o[`${p}O5`] : o[`${p}X`];
        o[`${p}XOR`] = s ^ ci;
        ci = s ? ci : di;
        o[`${p}CY`] = ci;
      }
    }
    // (#7491: select 1 the lower LUT, A or C; the F8's the F7AMUX)
    o.F7A = o.AX ? o.AO6 : o.BO6;
    o.F7B = o.CX ? o.CO6 : o.DO6;
    o.F8 = o.BX ? o.F7A : o.F7B;
    return o;
  };
  const sel = (o, p, m) => {
    switch (m) {
      case 'O6': return o[`${p}O6`];
      case 'O5': return o[`${p}O5`];
      case 'XOR': return o[`${p}XOR`];
      case 'CY': return o[`${p}CY`];
      case 'F7': return p === 'A' || p === 'B' ? o.F7A : o.F7B;
      case 'F8': return o.F8;
      case 'MC31': return o.AMC31 ?? 0;   // (the slice's shift register cascade: A's, by DMUX)
      case 'AX': case 'BX': case 'CX': case 'DX': case 'IN_B': return o[`${p}X`];
      case 'IN_A': return o[`${p}O5`];
      default: throw new NotModelled(`the slice ${inst.name}'s multiplexer setting ${p}: ${m}`);
    }
  };
  const control = get => {
    const { pin } = inputs(get);
    return { clk: (pin('CLK') ?? 0) ^ clkInv, ce: ceUsed ? pin('CE') ?? 0 : 1, sr: srUsed ? pin('SR') ?? 0 : 0 };
  };
  return {
    undriven,
    comb(get, put) {
      const o = w = compute(get);
      const sr = control(get).sr;
      for (const e of elems) if (e.gate) { const d = sel(o, e.p, e.mux); e.q = e.gate === 'AN' ? d & (1 - sr) : d | sr; }
      const q = (p, five) => elems.find(e => e.p === p && e.five === five)?.q ?? 0;
      for (const p of POS) {
        if (val(`${p}USED`) !== '#OFF') put(at(p), o[`${p}O6`]);
        const om = val(`${p}OUTMUX`);
        if (om !== '#OFF') put(at(`${p}MUX`), om === `${p}5Q` ? q(p, true) : sel(o, p, om));
        put(at(`${p}Q`), q(p, false));
      }
      if (carry && val('COUTUSED') !== '#OFF') put(at('COUT'), o.DCY);
    },
    // the latches: open while their gate (CLK, through CLKINV) is high and CE; SR forces SRINIT (asynchronous or not)
    latches(get) {
      const { clk, ce, sr } = control(get);
      let changed = false;
      for (const e of elems) if (e.latch && !e.gate) {
        const q = sr ? e.init : clk && ce ? sel(w, e.p, e.mux) : e.q;
        if (q !== e.q) { e.q = q; changed = true; }
      }
      return changed;
    },
    // the flip-flops' next values at this step: SR (synchronous on the edge, or at once), then CE and D on a rising edge
    edge(get) {
      const { clk, ce, sr } = control(get);
      mem.sample(inputs(get).pin, w, clk);
      return elems.map(e => {
        if (e.latch || e.gate) return e.q;
        const rise = e.prev === 0 && clk === 1;
        e.prev = clk;
        if (sr && (!sync || rise)) return e.init;
        return rise && ce ? sel(w, e.p, e.mux) : e.q;
      });
    },
    apply(next) { let changed = mem.write(); elems.forEach((e, k) => { if (e.q !== next[k]) { e.q = next[k]; changed = true; } }); return changed; },
    ffs() { return Object.fromEntries(elems.filter(e => !e.gate).map(e => [e.name, e.q])); },
    setFfs(state) { for (const e of elems) if (e.name in state) e.q = state[e.name]; },
  };
}

// A SLICEM's LUTs as RAMs and shift registers, as ISE configures them (research/s6/measured/mem.json, each primitive's
// XDL; fpga-sim-s6.test.js simulates every one of them against its primitive): a position's mode (<p>6RAMMODE) SPRAM64 /
// DPRAM64 (64 bits by A1 … A6), SPRAM32 / DPRAM32 (two halves of 32 by A1 … A5: O6's the #RAM value's bits 32 … 63, O5's
// its O5 value), SRL32 (32 stages, its address on A2 … A6, MC31 the last), SRL16 (O6's 16 stages the value's bits 0 … 15,
// O5's its O5 value's, on A2 … A5). Every position written at D's address (D1 … D6; CX the 7th bit with WA7USED: A, C
// written when it is 1, B, D when 0; BX the 8th with WA8USED: A, B when 1), on the clock's rising edge with WE (WEMUX: CE).
// The data: a 64-bit mode's and O5's from DX (D) or <p>DI1MUX's input (AX … DX, BDI1: B's, <q>MC31: the next one's
// cascade); O6's half in a 32-bit mode from the position's own <p>I.
const RAM_MODE = /^(SPRAM64|DPRAM64|SPRAM32|DPRAM32|SRL32|SRL16)$/;
function slicemMem(inst, val, at) {
  const mode = {}, hi = {}, lo = {}, reads = [];
  const hexBits = (s, n, from = 0) => { const m = /=0x([0-9A-F]+)$/i.exec(s || ''); let x = BigInt(`0x${m ? m[1] : '0'}`) >> BigInt(from); return Array.from({ length: n }, () => { const b = Number(x & 1n); x >>= 1n; return b; }); };
  for (const p of POS) {
    const v6 = val(`${p}6LUT`), v5 = val(`${p}5LUT`);
    if (!/^#RAM:/.test(v6) && !/^#RAM:/.test(v5)) continue;
    const m = val(`${p}6RAMMODE`) !== '#OFF' ? val(`${p}6RAMMODE`) : val(`${p}5RAMMODE`);
    if (!RAM_MODE.test(m)) throw new NotModelled(`the SLICEM ${inst.name}'s ${p} LUT as ${m}`);
    mode[p] = m;
    if (/64$/.test(m)) hi[p] = hexBits(v6, 64);
    else if (m === 'SRL32') hi[p] = hexBits(v6, 32);
    else if (/32$/.test(m)) { hi[p] = hexBits(v6, 32, 32); lo[p] = hexBits(v5, 32); }
    else { hi[p] = hexBits(v6, 16); lo[p] = hexBits(v5, 16); }
  }
  const ps = Object.keys(mode);
  const wa7 = val('WA7USED') !== '#OFF', wa8 = val('WA8USED') !== '#OFF', we = val('WEMUX');
  if (ps.length) {
    if (we !== 'CE') throw new NotModelled(`the SLICEM ${inst.name}'s WEMUX ${we}`);
    reads.push(['CLK', 'the RAMs'], ['CE', 'WEMUX']);
    if (wa7) reads.push(['CX', 'WA7USED']);
    if (wa8) reads.push(['BX', 'WA8USED']);
    for (const p of ps) {
      // (DI1: a 64-bit mode's or an SRL32's data, or the O5 half's when O5 is a RAM or a shift register)
      const d1 = p === 'D' ? 'DX' : val(`${p}DI1MUX`), usesDi1 = /64$/.test(mode[p]) || mode[p] === 'SRL32' || /^#RAM:/.test(val(`${p}5LUT`));
      if (usesDi1 && /^[A-D]X$/.test(d1)) reads.push([d1, p === 'D' ? 'D\'s DI1' : `${p}DI1MUX`]);
      if (/32$|16$/.test(mode[p]) && mode[p] !== 'SRL32') reads.push([`${p}I`, `${p}'s O6 half`]);
    }
  }
  const num = (l, from, k) => { let a = 0; for (let i = 0; i < k; i++) a |= l[`A${from + i}`] << i; return a; };
  let pending = null, prev = null;
  return {
    reads,
    has: p => p in mode,
    // O6, O5 and the cascade out of a position, read at its own address pins (l: A1 … A6)
    read(p, l) {
      const m = mode[p], o = {};
      if (/64$/.test(m)) o[`${p}O6`] = hi[p][num(l, 1, 6)];
      else if (/32$/.test(m) && m !== 'SRL32') { o[`${p}O6`] = hi[p][num(l, 1, 5)]; o[`${p}O5`] = lo[p][num(l, 1, 5)]; }
      else if (m === 'SRL32') { o[`${p}O6`] = hi[p][num(l, 2, 5)]; o[`${p}MC31`] = hi[p][31]; }
      else { o[`${p}O6`] = hi[p][num(l, 2, 4)]; o[`${p}O5`] = lo[p][num(l, 2, 4)]; o[`${p}MC31`] = hi[p][15]; }
      o[`${p}O6`] ??= 0; o[`${p}O5`] ??= 0;
      return o;
    },
    // at a step, before the edge: the writes the rising edge makes (applied by write(), after every slice sampled)
    sample(pin, w, clk) {
      const rise = prev === 0 && clk === 1;
      prev = clk;
      pending = null;
      if (!ps.length || !rise || !pin('CE')) return;
      const di1 = p => { const s = p === 'D' ? 'DX' : val(`${p}DI1MUX`); const m = /^([B-D])(DI1|MC31)$/.exec(s); return m ? (m[2] === 'DI1' ? di1(m[1]) : w[`${m[1]}MC31`] ?? 0) : pin(s) ?? 0; };
      let wa = 0;
      for (let i = 0; i < 6; i++) wa |= (pin(`D${i + 1}`) ?? 1) << i;
      const w7 = wa7 ? pin('CX') ?? 0 : null, w8 = wa8 ? pin('BX') ?? 0 : null;
      pending = ps.map(p => {
        const on = (w7 === null || w7 === +(p === 'A' || p === 'C')) && (w8 === null || w8 === +(p === 'A' || p === 'B'));
        return { p, on, d1: di1(p), d2: pin(`${p}I`) ?? 0 };
      });
      pending.wa = wa;
    },
    write() {
      if (!pending) return false;
      const wa = pending.wa;
      for (const { p, on, d1, d2 } of pending) {
        const m = mode[p];
        if (m === 'SRL32') { hi[p].unshift(d1); hi[p].length = 32; }
        else if (m === 'SRL16') { hi[p].unshift(d2); hi[p].length = 16; lo[p].unshift(d1); lo[p].length = 16; }
        else if (!on) continue;
        else if (/64$/.test(m)) hi[p][wa & 63] = d1;
        else { hi[p][wa & 31] = d2; lo[p][wa & 31] = d1; }
      }
      pending = null;
      return true;
    },
  };
}

// ------------------------------------------------------------------ both compared
/** Random inputs on both: null when they agree, else the first difference ({ cycle, start, what, netlist, xdl,
 *  inputs }). starts: runs of `cycles` from random states set alike in both (the flip-flops both have), after the run
 *  from the configuration's state. */
export function compareS6(nl, design, { cycles = 200, starts = 20, seed = 1, clock = 'clk' } = {}) {
  let a = seed >>> 0 || 1;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ins = nl.ports.filter(p => p.dir !== 'out').flatMap(p => p.bits.map(b => b.name)).filter(n => n !== clock);
  const hasClock = nl.ports.some(p => p.name === clock);
  const sorted = o => JSON.stringify(Object.entries(o).sort((x, y) => (x[0] < y[0] ? -1 : 1)));
  const undriven = xdlSimS6(design).undriven;
  if (undriven.length) return { cycle: -1, start: 0, what: `inputs read but not driven: ${undriven.slice(0, 5).map(u => `${u.inst} ${u.pin} (${u.why})`).join(', ')}${undriven.length > 5 ? ` and ${undriven.length - 5} more` : ''}`, undriven };
  for (let start = 0; start <= starts; start++) {
    const A = netlistSimS6(nl), B = xdlSimS6(design);
    const fa = A.ffs(), fb = B.ffs();
    const missing = Object.keys(fa).filter(k => !(k in fb));
    if (missing.length) return { cycle: -1, start, what: `flip-flops of the netlist not in the routed design: ${missing.slice(0, 5).join(', ')}` };
    if (start) { const st = Object.fromEntries(Object.keys(fa).map(k => [k, rnd() < 0.5 ? 1 : 0])); A.setFfs(st); B.setFfs(st); }
    else A.setFfs(Object.fromEntries(A.noInit.map(k => [k, fb[k]])));
    for (let k = 0; k < cycles; k++) {
      const x0 = Object.fromEntries(ins.map(n => [n, rnd() < 0.5 ? 1 : 0]));
      for (const clk of hasClock ? [0, 1] : [0]) {
        const x = hasClock ? { ...x0, [clock]: clk } : x0;
        A.step(x); B.step(x);
        const oa = sorted(A.out()), ob = sorted(B.out());
        if (oa !== ob) return { cycle: k, start, what: 'outputs', netlist: A.out(), xdl: B.out(), inputs: x, sims: [A, B] };
        const qa = A.ffs(), qb = B.ffs(), diff = Object.keys(qa).filter(n => qa[n] !== qb[n]);
        if (diff.length) return { cycle: k, start, what: `flip-flops ${diff.slice(0, 5).join(', ')}`, inputs: x };
      }
    }
  }
  return null;
}
