// Test helper (not a test file): the Spartan-6's block RAMs and DSP48A1 for fpga-sim-s6.js (#7512), one behavioural
// model of each that both simulators use: the netlist's cell with its parameters, the routed design's site with the same
// parameters read back from its XDL configuration (src/fpga/s6/xdl.js bramCfg / dspCfg). Their comparison checks what
// the implementation does to them, the settings written, the pins' names and bits and the nets; not the model itself,
// which is UG383's (the block RAM) and UG389's (the DSP48A1) as far as the examples use them, anything else refused.
//
//   hardModel(type, param, pin, NotModelled)   param(name) -> { int(def), str(def), bits(n) }; pin(name, i?) -> 0 | 1
//     -> { read(put) (its outputs, by put(name, i | null, value)), edge() -> apply() (its clocks' rising edges) }
import { paramBits } from '../src/fpga/netlist.js';

const BRAM_SHIFT = { 1: 0, 2: 1, 4: 2, 9: 3, 18: 4, 36: 5 };
// a width's data and parity bits a word
const dataBits = w => (w === 36 ? 32 : w === 18 ? 16 : w === 9 ? 8 : w), parBits = w => (w === 36 ? 4 : w === 18 ? 2 : w === 9 ? 1 : 0);

export function hardModel(type, param, pin, NotModelled) {
  if (type === 'RAMB16BWER' || type === 'RAMB8BWER') return bram(type, param, pin, NotModelled);
  if (type === 'DSP48A1') return dsp(param, pin, NotModelled);
  return null;
}

// ------------------------------------------------------------------ RAMB16BWER, RAMB8BWER
function bram(type, param, pin, NotModelled) {
  const r8 = type === 'RAMB8BWER', words = r8 ? 32 : 64, pwords = r8 ? 4 : 8;
  // (RSTTYPE ASYNC: RST sets the output latch to SRVAL at once, as UG383's, read() below)
  const async = param('RSTTYPE').str('SYNC') === 'ASYNC';
  const sdp = r8 && param('RAM_MODE').str('TDP') === 'SDP';
  // the contents: INIT_xx's 256 bits each, then INITP_xx's
  const mem = [], par = [];
  for (let k = 0; k < words; k++) mem.push(...param(`INIT_${k.toString(16).toUpperCase().padStart(2, '0')}`).bits(256));
  for (let k = 0; k < pwords; k++) par.push(...param(`INITP_${k.toString(16).toUpperCase().padStart(2, '0')}`).bits(256));
  // the RAMB8BWER's pins' names (its ports' in TDP, the write and read ports' in SDP)
  const N = r8 ? { CLKA: 'CLKAWRCLK', CLKB: 'CLKBRDCLK', ENA: 'ENAWREN', ENB: 'ENBRDEN', REGCEA: 'REGCEA', REGCEB: 'REGCEBREGCE', RSTA: 'RSTA', RSTB: 'RSTBRST',
    WEA: 'WEAWEL', WEB: 'WEBWEU', ADDRA: 'ADDRAWRADDR', ADDRB: 'ADDRBRDADDR', DIA: 'DIADI', DIB: 'DIBDI', DIPA: 'DIPADIP', DIPB: 'DIPBDIP', DOA: 'DOADO', DOB: 'DOBDO', DOPA: 'DOPADOP', DOPB: 'DOPBDOP' }
    : Object.fromEntries(['CLK', 'EN', 'REGCE', 'RST', 'WE', 'ADDR', 'DI', 'DIP', 'DO', 'DOP'].flatMap(b => ['A', 'B'].map(x => [`${b}${x}`, `${b}${x}`])));
  const abits = r8 ? 13 : 14, wes = r8 ? 2 : 4;
  const ports = ['A', 'B'].map(x => {
    const w = param(`DATA_WIDTH_${x}`).int(r8 ? 18 : 36);
    if (w && !(w in BRAM_SHIFT)) throw new NotModelled(`the ${type}'s DATA_WIDTH_${x} ${w}`);
    const init = param(`INIT_${x}`).bits(36), srval = param(`SRVAL_${x}`).bits(36);
    return { x, w, d: dataBits(w), p: parBits(w), reg: param(`DO${x}_REG`).int(0), mode: param(`WRITE_MODE_${x}`).str('WRITE_FIRST'),
      rstram: param(`EN_RSTRAM_${x}`).str('TRUE') === 'TRUE', prioSr: param(`RST_PRIORITY_${x}`).str('CE') === 'SR',
      init, srval, latch: init.slice(), out: init.slice(), prev: null };
  });
  for (const pt of ports) if (pt.w && !/^(WRITE_FIRST|READ_FIRST|NO_CHANGE)$/.test(pt.mode)) throw new NotModelled(`the ${type}'s WRITE_MODE_${pt.x} ${pt.mode}`);
  const bus = (name, n) => Array.from({ length: n }, (_, i) => pin(N[name], i));
  const num = bits => bits.reduce((a, b, i) => a | (b << i), 0);
  // a port's word (its data bits then its parity bits) at an address, and its write with byte enables
  const word = (pt, a) => [...Array.from({ length: pt.d }, (_, j) => mem[(a * pt.d + j) % mem.length]), ...Array.from({ length: pt.p }, (_, j) => par[(a * pt.p + j) % par.length])];
  const write = (pt, a, di, dip, we) => {
    for (let j = 0; j < pt.d; j++) if (we[pt.w >= 18 ? j >> 3 : 0]) mem[(a * pt.d + j) % mem.length] = di[j];
    for (let j = 0; j < pt.p; j++) if (we[pt.w >= 18 ? j : 0]) par[(a * pt.p + j) % par.length] = dip[j];
  };
  // SDP (a RAMB8BWER 36 bits wide): written by port A's pins (DIADI, DIBDI the data's high half), read by port B's
  const sdpW = 36;
  return {
    read(put) {
      if (async) for (const pt of ports) if (pt.w && pt.rstram && !pt.reg && pin(N[`RST${pt.x}`])) { pt.latch = pt.srval.slice(); pt.out = pt.latch.slice(); }
      if (sdp) {
        const o = ports[1].out;
        for (let j = 0; j < 32; j++) put(j < 16 ? N.DOA : N.DOB, j % 16, o[j]);
        for (let j = 0; j < 4; j++) put(j < 2 ? N.DOPA : N.DOPB, j % 2, o[32 + j]);
        return;
      }
      for (const pt of ports) if (pt.w) {
        for (let j = 0; j < pt.d; j++) put(N[`DO${pt.x}`], j, pt.out[j]);
        for (let j = 0; j < pt.p; j++) put(N[`DOP${pt.x}`], j, pt.out[pt.d + j]);
      }
    },
    edge() {
      const acts = [];
      if (sdp) {
        const wp = ports[0], rp = ports[1];
        const wclk = pin(N.CLKA), rclk = pin(N.CLKB), wr = wp.prev === 0 && wclk === 1, rd = rp.prev === 0 && rclk === 1;
        wp.prev = wclk; rp.prev = rclk;
        const p36 = { w: sdpW, d: 32, p: 4 };
        if (wr && pin(N.ENA)) {
          const a = num(bus('ADDRA', abits)) >> 5, di = [...bus('DIA', 16), ...bus('DIB', 16)], dip = [...bus('DIPA', 2), ...bus('DIPB', 2)];
          const we = [...bus('WEA', 2), ...bus('WEB', 2)];
          acts.push(() => write(p36, a, di, dip, we));
        }
        if (rd) {
          const en = pin(N.ENB), rst = pin(N.RSTB), a = num(bus('ADDRB', abits)) >> 5, regce = pin(N.REGCEB);
          acts.push(() => readPort(rp, en, rst, regce, () => word(p36, a), false));
        }
        return () => { for (const f of acts) f(); return acts.length > 0; };
      }
      for (const pt of ports) {
        if (!pt.w) continue;
        const clk = pin(N[`CLK${pt.x}`]), rise = pt.prev === 0 && clk === 1;
        pt.prev = clk;
        if (!rise) continue;
        const en = pin(N[`EN${pt.x}`]), rst = pin(N[`RST${pt.x}`]), regce = pin(N[`REGCE${pt.x}`]);
        const a = num(bus(`ADDR${pt.x}`, abits)) >> BRAM_SHIFT[pt.w], we = bus(`WE${pt.x}`, wes);
        const di = bus(`DI${pt.x}`, pt.d), dip = bus(`DIP${pt.x}`, pt.p), writing = en && we.slice(0, pt.w >= 18 ? Math.ceil(pt.d / 8) : 1).some(Boolean);
        // (the reads of both ports before either port's write: READ_FIRST's old word, WRITE_FIRST's new one)
        const old = word(pt, a);
        acts.push({ pt, w: () => { if (writing) write(pt, a, di, dip, we); },
          r: () => readPort(pt, en, rst, regce, () => (pt.mode === 'READ_FIRST' || !writing ? old : word(pt, a)), writing && pt.mode === 'NO_CHANGE') });
      }
      return () => { for (const f of acts) f.w(); for (const f of acts) f.r(); return acts.length > 0; };
    },
  };
  // a port's output latch (SRVAL on RST when EN_RSTRAM, the word when EN, NO_CHANGE kept while writing) and its register
  function readPort(pt, en, rst, regce, wordOf, keep) {
    const latchRst = pt.rstram && rst && (en || pt.prioSr) && !pt.reg;
    const before = pt.latch;
    if (latchRst) pt.latch = pt.srval.slice();
    else if (en && !keep) pt.latch = wordOf();
    if (pt.reg) {
      if (rst && (regce || pt.prioSr)) pt.out = pt.srval.slice();
      else if (regce) pt.out = before.slice();
    } else pt.out = pt.latch.slice();
  }
}

// ------------------------------------------------------------------ DSP48A1
function dsp(param, pin, NotModelled) {
  const R = Object.fromEntries(['A0REG', 'A1REG', 'B0REG', 'B1REG', 'CREG', 'DREG', 'MREG', 'PREG', 'OPMODEREG', 'CARRYINREG', 'CARRYOUTREG'].map(k => [k, param(k).int(k === 'CARRYOUTREG' ? 1 : 0)]));
  if (param('RSTTYPE').str('SYNC') !== 'SYNC') throw new NotModelled(`the DSP48A1's RSTTYPE ${param('RSTTYPE').str('SYNC')}`);
  const cascade = param('B_INPUT').str('DIRECT') === 'CASCADE', cinSel = param('CARRYINSEL').str('OPMODE5');
  const big = (name, n) => { let x = 0n; for (let i = 0; i < n; i++) if (pin(name, i)) x |= 1n << BigInt(i); return x; };
  const sx = (x, n) => BigInt.asIntN(n, x), ux = (x, n) => BigInt.asUintN(n, x);
  // the registers (each its CE and RST), their value at configuration 0
  const r = { a0: 0n, a1: 0n, b0: 0n, b1: 0n, c: 0n, d: 0n, m: 0n, p: 0n, op: 0n, cin: 0n, cout: 0n };
  let prev = null;
  const path = () => {
    const op = R.OPMODEREG ? r.op : big('OPMODE', 8), bit = k => (op >> BigInt(k)) & 1n;
    const a0 = R.A0REG ? r.a0 : big('A', 18), a1 = R.A1REG ? r.a1 : a0;
    const b0 = R.B0REG ? r.b0 : cascade ? big('BCIN', 18) : big('B', 18);
    const d = R.DREG ? r.d : big('D', 18), c = R.CREG ? r.c : big('C', 48);
    const pre = bit(4) ? ux(bit(6) ? d - b0 : d + b0, 18) : b0;
    const b1 = R.B1REG ? r.b1 : pre;
    const m = ux(sx(a1, 18) * sx(b1, 18), 36), mo = R.MREG ? r.m : m;
    const x = [0n, ux(sx(mo, 36), 48), r.p, (ux(d, 12) << 36n) | (a1 << 18n) | b1][Number(op & 3n)];
    const z = [0n, big('PCIN', 48), r.p, c][Number((op >> 2n) & 3n)];
    const cinIn = cinSel === 'CARRYIN' ? BigInt(pin('CARRYIN', null)) : bit(5), cin = R.CARRYINREG ? r.cin : cinIn;
    const sum = bit(7) ? z - (x + cin) : z + x + cin, post = ux(sum, 48), cout = (bit(7) ? (sum < 0n ? 0n : 1n) : (sum >> 48n) & 1n);
    return { op, a0, a1, b0, b1, d, c, pre, m, mo, post, cout, cinIn, p: R.PREG ? r.p : post, co: R.CARRYOUTREG ? r.cout : cout };
  };
  return {
    read(put) {
      const v = path(), bits = (name, x, n) => { for (let i = 0; i < n; i++) put(name, i, Number((x >> BigInt(i)) & 1n)); };
      bits('P', v.p, 48); bits('PCOUT', v.p, 48); bits('BCOUT', v.b1, 18); bits('M', v.mo, 36);
      put('CARRYOUT', null, Number(v.co)); put('CARRYOUTF', null, Number(v.co));
    },
    edge() {
      const clk = pin('CLK', null), rise = prev === 0 && clk === 1;
      prev = clk;
      if (!rise) return () => false;
      const v = path(), ce = n => pin(`CE${n}`, null), rst = n => pin(`RST${n}`, null);
      const upd = (k, val, n) => (rst(n) ? 0n : ce(n) ? val : r[k]);
      const next = {
        a0: upd('a0', big('A', 18), 'A'), a1: upd('a1', v.a0, 'A'), b0: upd('b0', cascade ? big('BCIN', 18) : big('B', 18), 'B'), b1: upd('b1', v.pre, 'B'),
        c: upd('c', big('C', 48), 'C'), d: upd('d', big('D', 18), 'D'), m: upd('m', v.m, 'M'), p: upd('p', v.post, 'P'),
        op: upd('op', big('OPMODE', 8), 'OPMODE'), cin: upd('cin', v.cinIn, 'CARRYIN'), cout: upd('cout', v.cout, 'CARRYIN'),
      };
      return () => { const ch = Object.keys(next).some(k => r[k] !== next[k]); Object.assign(r, next); return ch; };
    },
  };
}

/** A netlist cell's parameter (Yosys's: a binary string, or a string). */
export const netlistParam = c => name => {
  const v = c.params[name];
  return { int: def => (v === undefined ? def : typeof v === 'number' ? v : /^[01]+$/.test(v) ? parseInt(v, 2) : +v), str: def => (v === undefined ? def : String(v).trim()),
    bits: n => { const b = v === undefined ? [] : paramBits(v) || []; return Array.from({ length: n }, (_, i) => b[i] || 0); } };
};
/** A site's setting from its XDL configuration (bramCfg / dspCfg's: decimal or hex). */
export const xdlParam = cfg => name => {
  const v = cfg.get(name)?.value;
  return { int: def => (v === undefined || v === '#OFF' ? def : +v), str: def => (v === undefined || v === '#OFF' ? def : v),
    bits: n => { let x = BigInt(`0x${v && v !== '#OFF' ? v.replace(/^0x/i, '') : '0'}`); return Array.from({ length: n }, () => { const b = Number(x & 1n); x >>= 1n; return b; }); } };
};
