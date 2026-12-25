// Silinx toolchain - a DSP48A1's timing arcs (#10488), by its registers and its operation, as trce has them:
//
//   dspArcs6(inst, ins, outs, constants, D) -> { comb, setup, clkToOut, limits }   (sliceArcs6's, on the site's pins)
//
// constants: Map input pin -> 0 or 1, the pins on a constant net. D: the delays (ns) of a speed grade, a model's arcs.dsp
// (research/s6/dsp-arcs6.mjs). limits: [[from, ns]], the least period of a register to register path inside the block:
// trce's component switching limits, which its path report leaves out.
//
// What is between two registers, or a pin and one, takes longer by what the operation uses. OPMODE's bits say it: a bit
// from a signal can be either, so its slowest operation counts.
//   the multiplier  OPMODE(1:0) = 01
//   both inputs of the post-adder  OPMODE(1:0) and OPMODE(3:2) neither 00
//   the pre-adder  OPMODE(4)

/** The operations OPMODE's constant bits leave: Set of 'm' (the multiplier), 'b' (both inputs) and 'p' (the pre-adder) together, '' none. */
export function dspModes(constants) {
  const bits = [0, 1, 2, 3, 4].map(i => { const v = constants.get(`OPMODE${i}`); return v === undefined ? [0, 1] : [v]; }), out = new Set();
  for (const a of bits[0]) for (const b of bits[1]) for (const c of bits[2]) for (const d of bits[3]) for (const p of bits[4])
    out.add(`${a && !b ? 'm' : ''}${(a || b) && (c || d) ? 'b' : ''}${p ? 'p' : ''}`);
  return out;
}

/** A delay by operation: a number, or { operation: ns }, one with none of its own the slowest of those in it. */
export function delayIn(d, modes) {
  if (d === undefined || typeof d === 'number') return d;
  const of = m => d[m] ?? Math.max(...Object.keys(d).filter(k => [...k].every(c => m.includes(c))).map(k => d[k]));
  return Math.max(...[...modes].map(of));
}
const VARIABLE = (constants, i) => constants.get(`OPMODE${i}`) === undefined;
const FIRST = { A: ['A0REG', 'A1REG'], B: ['B0REG', 'B1REG'], C: ['CREG'], D: ['DREG'], OPMODE: ['OPMODEREG'] };
const CLOCKED = { A: ['A0REG', 'A1REG'], B: ['B0REG', 'B1REG'], C: ['CREG'], D: ['DREG'], M: ['MREG'], P: ['PREG'], OPMODE: ['OPMODEREG'], CARRYIN: ['CARRYINREG', 'CARRYOUTREG'] };

/** A register after its clock at P (or CARRYOUTF) with no register there: the slowest of those with a way to it, or none. */
function toP(reg, constants, D, by) {
  const from = [], add = (r, d = D.out[r]) => { if (r === 'preP' || reg(r)) from.push(by(d)); };
  add('MREG'); add('CREG'); add('OPMODEREG');
  if (!reg('MREG')) {
    if (reg('A0REG') || reg('B0REG')) { if (!reg('B1REG')) from.push(by(D.out.B0REG)); else from.push(by(D.out.B1REG)); }
    else if (reg('A1REG') || reg('B1REG')) from.push(by(D.out.B1REG));
    if (!reg('B1REG')) { add('DREG'); if (reg('OPMODEREG') && (VARIABLE(constants, 4) || VARIABLE(constants, 6))) add('preP'); }
  }
  return from.length ? Math.max(...from) : null;
}

/** The same at M with no MREG. */
function toM(reg, D, by) {
  const from = reg('B1REG') ? [D.outM.B1REG] : [...reg('DREG') ? [D.outM.DREG] : [], ...reg('OPMODEREG') ? [D.outM.OPMODEREG] : [],
    ...reg('A0REG') || reg('B0REG') ? [by(D.outM.B0REG)] : reg('A1REG') ? [D.outM.B1REG] : []];
  return from.length ? Math.max(...from) : null;
}

/** The least periods inside the block, by the registers there are: from the last of each input's (B1REG: the pre-adder's too). */
function limitsOf(reg, constants, D, by) {
  const L = D.limit, out = [], sum = reg('CARRYOUTREG'), end = sum ? 'CARRYOUTREG' : reg('PREG') ? 'PREG' : null;
  const from = Object.entries({
    A1REG: reg('A1REG') || reg('B1REG'), A0REG: reg('A0REG') && !reg('A1REG') || reg('B0REG') && !reg('B1REG'), DREG: reg('DREG') && !reg('B1REG'),
    OPMODEREG: reg('OPMODEREG') && !reg('B1REG') && (VARIABLE(constants, 4) || VARIABLE(constants, 6)),
  }).filter(([, there]) => there).map(([r]) => r);
  const to = reg('MREG') ? [L.inMreg, 'MREG'] : [sum ? L.inSum : L.inPreg, end];
  if (to[1]) for (const r of from) out.push([`${r} to ${to[1]}`, by(to[0][r])]);
  if (reg('MREG') && end) out.push([`MREG to ${end}`, L.mregSum]);
  if (sum || reg('PREG') && by({ '': 0, b: 1 })) out.push([`${end} to itself`, by(L.sum)]);
  return out;
}

export function dspArcs6(inst, ins, outs, constants, D) {
  const cfg = new Map(inst.cfg.map(c => [c.attr, c.value])), reg = r => cfg.get(r) === '1', modes = dspModes(constants), by = d => delayIn(d, modes);
  const comb = [], setup = [], clkToOut = [], M = reg('MREG'), sum = reg('CARRYOUTREG'), end = sum || reg('PREG'), P = outs.filter(o => /^(P\d|CARRYOUTF)/.test(o)), Ms = outs.filter(o => /^M\d/.test(o));
  const through = (i, d) => { if (!reg('PREG')) for (const o of P) comb.push([i, o, d]); };
  for (const i of ins) {
    if (constants.has(i)) continue;
    const [, p, n] = /^([ABCD]|OPMODE)(\d+)$/.exec(i) ?? [], ce = /^(CE|RST)(\w+)$/.exec(i);
    if (ce && CLOCKED[ce[2]]?.some(reg)) { if (ce[1] === 'CE' || cfg.get('RSTTYPE') !== 'ASYNC') setup.push([i, ce[1] === 'CE' ? D.ce : D.rst[ce[2]]]); continue; }
    if (!p) continue;
    const at = d => (Array.isArray(d) ? d[n] : by(d)), first = FIRST[p].find(reg), pre = p === 'OPMODE' && (n === '4' || n === '6');
    if (first) { setup.push([i, at(D.own[first])]); continue; }
    if (p === 'C') { if (end) setup.push([i, by(sum ? D.sum.C : D.preg.C)]); through(i, by(D.comb.C)); continue; }
    if (p === 'D' && reg('B1REG')) { setup.push([i, reg('PREG') && !M ? by(D.dThenB1.preg) : D.dThenB1.own]); through(i, by(D.dThenB1.comb)); continue; }
    if (pre && (M || reg('B1REG'))) { setup.push([i, reg('B1REG') ? by({ '': D.own.B1REG.p }) : D.mreg[i]]); if (end) setup.push([i, D.sum.OPMODE[0]]); through(i, D.comb.OPMODE[0]); continue; }
    // (the multiplier's inputs: into the MREG, those of the concatenation beyond it too)
    if (M && p !== 'OPMODE') setup.push([i, p === 'B' && end ? D.mreg.Bsum : by(D.mreg[p])]);
    const around = [...modes].filter(m => !m.includes('m')), beyond = d => (M && p !== 'OPMODE' ? (around.length ? delayIn(d, around) : null) : at(d));
    const s = end ? beyond((!sum && D.preg[p]) || D.sum[p]) : null;
    // (D's to P with the MREG: trce takes the slowest operation of an OPMODE from signals, though the MREG is on its way)
    const c = p === 'D' && around.length ? by(D.comb.D) : beyond(D.comb[p]);
    if (s !== null) setup.push([i, s]);
    if (c !== null) through(i, c);
    if (!M && Ms.length && (p !== 'OPMODE' || pre)) for (const o of Ms) comb.push([i, o, by(D.combM[p === 'OPMODE' ? i : p])]);
  }
  const p = reg('PREG') ? D.out.PREG : toP(reg, constants, D, by), m = M ? D.outM.MREG : toM(reg, D, by);
  if (p !== null) for (const o of P) clkToOut.push([o, sum && /^C/.test(o) ? D.out.PREG : p]);
  if (m !== null) for (const o of Ms) clkToOut.push([o, m]);
  return { comb, setup, clkToOut, limits: limitsOf(reg, constants, D, by) };
}
