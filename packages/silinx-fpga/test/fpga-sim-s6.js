// Test helper (not a test file): the Spartan-6's implemented design simulated against its netlist (#7512), as
// fpga-sim.js does for the Spartan-3E, without ISE.
//
//   netlistSimS6(nl)    the Yosys netlist (src/fpga/netlist.js) as its cells work: LUT1 .. LUT6, INV, MUXF7 / MUXF8,
//                       CARRY4, the FD* / LD* flip-flops and latches, IBUF / OBUF / OBUFT / BUFG
//   xdlSimS6(design)    the routed design (src/xdl.js parseXdl of open/routed.xdl): each SLICEX / SLICEL / SLICEM as UG384
//                       describes its elements, read from its configuration strings, and the nets of its site pins; the
//                       IOBs (a port bit by its PAD) and BUFGs; the routing's own sites (route-throughs, TIEOFFs) left out
//   compareS6(nl, design, { cycles, starts, seed, clock })   first the site pins a setting reads that no net drives
//                       (the carry's DI or a flip-flop's D from AX … DX, a wide multiplexer's select, CE, SR, CLK): a
//                       difference of its own; then both run on the same random inputs, from their
//                       configuration's state and from random states set alike in both: every flip-flop (by its netlist
//                       cell's name, which the XDL's configuration carries) and every output compared at each step
//
// Both: step({ port bit: 0 | 1 }) applies the inputs and settles (a flip-flop takes its D on its clock's rising edge,
// found by comparing the clock with its value at the step before); out() -> { port bit: 0 | 1 | 'z' }; ffs() -> { cell:
// q }; setFfs({ cell: q }). A cell or a setting neither models is refused (NotModelled), never simulated as something else.
//
// The wide multiplexers as ISE places them (#7491): F7AMUX = AX ? A : B, F7BMUX = CX ? C : D, F8MUX = BX ? F7AMUX :
// F7BMUX (select 1 the lower LUT, as ISE puts a RAM128X1S's and a RAM256X1S's halves, research/s6/measured/mem.json:
// fpga-sim-s6.test.js checks the two agree).
import { evalLut } from '../src/xdl.js';
import { paramBits, paramInt } from '../src/fpga/netlist.js';

export class NotModelled extends Error {}

const POS = ['A', 'B', 'C', 'D'];

// ------------------------------------------------------------------ the netlist
export function netlistSimS6(nl) {
  const v = new Array(nl.nets.length).fill(0);
  v[1] = 1;
  const inPorts = new Map(), outPorts = new Map();
  for (const p of nl.ports) for (const b of p.bits) (p.dir === 'out' ? outPorts : inPorts).set(b.name, b.net);
  const ffs = [];
  for (const c of nl.cells) {
    const m = /^(FDRE|FDSE|FDCE|FDPE|LDCE|LDPE)(_1)?$/.exec(c.type);
    if (m) { ffs.push({ c, kind: m[1], neg: !!m[2], q: paramBits(c.params.INIT)?.[0] ?? (/^(FDSE|FDPE|LDPE)$/.test(m[1]) ? 1 : 0), prev: null }); continue; }
    if (!/^(LUT[1-6]|INV|MUXF[78]|CARRY4|IBUF|IBUFG|OBUF|OBUFT|BUFG)$/.test(c.type)) throw new NotModelled(`the netlist's ${c.type} ${c.name}`);
  }
  const p = (c, k) => v[c.pins[k]] ?? 0;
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
        else if (/^(IBUF|IBUFG|OBUF|BUFG)$/.test(c.type)) put(c.pins.O, p(c, 'I'));
        else if (c.type === 'OBUFT') put(c.pins.O, p(c, 'T') ? 'z' : p(c, 'I'));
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
    const next = [];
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
    return changed;
  };
  return {
    step(inputs) {
      for (const [k, x] of Object.entries(inputs)) if (inPorts.has(k)) v[inPorts.get(k)] = x;
      comb();
      for (let r = 0; r < 4 && edge(); r++) comb();
    },
    out() { return Object.fromEntries([...outPorts].map(([k, n]) => [k, v[n] ?? 0])); },
    ffs() { return Object.fromEntries(ffs.map(f => [f.c.name, f.q])); },
    net: n => v[n],
    // (the flip-flops with no initial value, Yosys's INIT x: whatever the implementation starts them at is right)
    noInit: ffs.filter(f => /x/i.test(String(f.c.params.INIT ?? 'x'))).map(f => f.c.name),
    setFfs(state) { for (const f of ffs) if (f.c.name in state) f.q = state[f.c.name]; comb(); },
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
  const slices = [], bufgs = [];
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
    else throw new NotModelled(`the ${inst.type} ${inst.name}`);
  }
  const get = n => (n === undefined ? undefined : v[n]);
  const comb = () => {
    for (let it = 0; it < 500; it++) {
      let changed = false;
      const put = (n, x) => { if (n !== undefined && !konst.has(n) && v[n] !== x) { v[n] = x; changed = true; } };
      for (const b of bufgs) put(b.o, get(b.i) ?? 0);
      for (const s of slices) s.comb(get, put);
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
        const next = slices.map(s => s.edge(get));
        if (!slices.map((s, k) => s.apply(next[k])).some(Boolean)) break;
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
  for (const p of POS) for (const l of ['6LUT', '5LUT']) if (/^#(RAM|SHIFT|SRL)/.test(val(`${p}${l}`))) throw new NotModelled(`the SLICEM ${inst.name}'s ${p}${l} ${val(`${p}${l}`)}`);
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
      o[`${p}O6`] = e6 === null ? 0 : evalLut(e6, l);
      o[`${p}O5`] = e5 === null ? 0 : evalLut(e5, l);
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
      return elems.map(e => {
        if (e.latch || e.gate) return e.q;
        const rise = e.prev === 0 && clk === 1;
        e.prev = clk;
        if (sr && (!sync || rise)) return e.init;
        return rise && ce ? sel(w, e.p, e.mux) : e.q;
      });
    },
    apply(next) { let changed = false; elems.forEach((e, k) => { if (e.q !== next[k]) { e.q = next[k]; changed = true; } }); return changed; },
    ffs() { return Object.fromEntries(elems.filter(e => !e.gate).map(e => [e.name, e.q])); },
    setFfs(state) { for (const e of elems) if (e.name in state) e.q = state[e.name]; },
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
