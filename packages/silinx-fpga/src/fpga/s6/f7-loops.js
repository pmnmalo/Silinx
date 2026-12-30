// Silinx toolchain - the Spartan-6's wide multiplexers in nextpnr's timing (#11906): nextpnr's packer times an F7
// multiplexer's output from the four LUTs and the four bypass inputs of its slice, not from its own two LUTs and its
// select alone (#10647 corrected Silinx's: timing-arcs.js). Logic from that output back to the slice's other half is then a
// combinational loop to nextpnr, which stops, though the design has none.
//
//   f7LoopS6(nl, packed) -> whether nextpnr's packing of the design has such a loop (Silinx's Map is used then)
import { paramInt } from '../netlist.js';
import { lutInputs } from './pack.js';

const POS = ['A', 'B', 'C', 'D'];
const index = pin => +(/<(\d+)>/.exec(pin)?.[1] ?? 0);

// a carry chain's stage: its sum from the stages below and its own S, its carry out from its own DI too
function carryReaches(from, to) {
  if (/^C/.test(from)) return true;
  return from.startsWith('S') || to.startsWith('CO') ? index(from) <= index(to) : index(from) < index(to);
}
// whether an input of a cell reaches an output of it with no clock between
function reaches(c, from, to) {
  if (/^(LUT\d|INV|BUF|MUXF[78])$/.test(c.type)) return true;
  if (c.type === 'CARRY4') return carryReaches(from, to);
  if (/^(RAM\d|SRL)/.test(c.type)) return /^(A|DPRA|ADDR)/.test(from);   // (a LUT's memory: read at its address)
  return c.type === 'DSP48A1' && !['MREG', 'PREG'].some(r => paramInt(c.params[r], 0) & 1);
}

/** Whether nextpnr's timing of the packed design has a combinational loop through an F7 multiplexer's slice. */
export function f7LoopS6(nl, packed) {
  const next = new Map();   // net -> the nets it reaches
  const add = (from, to) => { if (from > 1 && to > 1) (next.get(from) || next.set(from, []).get(from)).push(to); };
  // nextpnr's arcs to the F7s' outputs that leave by the multiplexed output
  for (const s of packed.slices) for (const [half, p] of [['A', 'A'], ['B', 'C']]) {
    const f7 = s.f7[half];
    if (typeof f7 !== 'number' || s.pos[p].mux !== 'f7') continue;
    const out = nl.cells[f7].pins.O;
    for (const q of POS) {
      const { o6, x } = s.pos[q];
      if (typeof o6 === 'number') for (const n of lutInputs(nl.cells[o6])) add(n, out);
      if (x !== null) add(x, out);
    }
  }
  if (!next.size) return false;
  const starts = [...next.keys()];
  for (const c of nl.cells) {
    const pins = Object.entries(c.pins), isOut = p => c.dirs[p.replace(/<\d+>$/, '')] === 'output';
    for (const [to, n] of pins) if (isOut(to)) for (const [from, m] of pins) if (!isOut(from) && reaches(c, from, to)) add(m, n);
  }
  // a net reached again on the way from it
  const done = new Map();   // net -> false on the way, true with all it reaches seen
  for (const start of starts) {
    if (done.has(start)) continue;
    const way = [[start, 0]];
    done.set(start, false);
    while (way.length) {
      const at = way.at(-1), to = next.get(at[0])?.[at[1]++];
      if (to === undefined) { done.set(at[0], true); way.pop(); } else if (!done.has(to)) { done.set(to, false); way.push([to, 0]); } else if (!done.get(to)) return true;
    }
  }
  return false;
}
