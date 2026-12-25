// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Two versions of a register map merged by their registers (#10555), as core/drawing-merge.js merges a drawing by its
// objects, a register known by its name, plus what a drawing's objects do not have: an address, which two registers
// cannot share.
//   - A register both sides changed differently: a conflict of that register, Mine or Theirs.
//   - A register theirs added at an address mine uses, or over its bytes: moved to the next free address (the first free
//     one of the map when none is left after it), and said (`moved`), since a program that uses the address by its
//     number has to follow. No free address left: an error, nothing merged.
//   - A register one side moved (or made wider) onto one the other side added or moved: a conflict.
//   - A register theirs still has at the address an earlier merge moved it from: it keeps the address it has here.
//   - The bus changed to AXI4-Lite on one side, whose registers are words: the other side's registers take the words the
//     editor gives them (web/js/regmap-editor.js), those it added the words after.
// The result is checked by the caller (core/regmap.js checkRegmap, core/git-resolve.js). Isomorphic.
import { mergeDrawings } from './drawing-merge.js';
import { AXI_WINDOW, REG_ADDR_MAX, hexByte, normalizeRegmap, regBytes } from './regmap.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const keyOf = r => r.name.toLowerCase();   // (VHDL's names: their case aside)
const byKey = regs => new Map(regs.map(r => [keyOf(r), r]));
const distinct = m => new Set(m.registers.map(keyOf)).size === m.registers.length;

// a bus's addresses: a register's size and step in them, the last address
const spaceOf = bus => (bus === 'axi' ? { size: () => 4, step: 4, last: AXI_WINDOW - 1 } : { size: regBytes, step: 1, last: REG_ADDR_MAX });
const fits = (r, s) => Number.isInteger(r.addr) && r.addr >= 0 && r.addr % s.step === 0 && r.addr + s.size(r) - 1 <= s.last;
const over = (a, b, s) => Number.isInteger(a.addr) && Number.isInteger(b.addr) && a.addr < b.addr + s.size(b) && b.addr < a.addr + s.size(a);
const placed = (a, b, s) => a.addr === b.addr && s.size(a) === s.size(b);

// the three versions' registers on `bus`: with AXI4-Lite, those of a version on another bus on words (the base's in their
// order, as the editor's; one a side added, or moved, on a word after them)
function onBus(bus, base, mine, theirs) {
  if (bus !== 'axi') return [base, mine, theirs].map(m => m.registers);
  const word = new Map(), byAddr = regs => [...regs].sort((a, b) => (a.addr ?? 0) - (b.addr ?? 0));
  byAddr(base.registers).forEach((r, i) => word.set(keyOf(r), { was: r.addr, addr: base.bus === 'axi' ? r.addr : 4 * i }));
  const after = Math.max(-4, ...[...word.values()].map(w => w.addr)) + 4;
  return [base, mine, theirs].map(m => {
    if (m.bus === 'axi') return m.registers;
    let next = after;
    const at = new Map();
    for (const r of byAddr(m.registers)) {
      const w = word.get(keyOf(r));
      if (w && w.was === r.addr) at.set(r, w.addr); else { at.set(r, next); next += 4; }
    }
    return m.registers.map(r => ({ ...r, addr: at.get(r) }));
  });
}

// the versions' registers by their names, on `bus`; a register theirs has where it was, its address here taken by another
// since mine moved it (an earlier merge did): at mine's address, in the base too
function sides(bus, base, mine, theirs) {
  const [B, M, T] = onBus(bus, base, mine, theirs).map(byKey), s = spaceOf(bus);
  for (const [k, t] of T) {
    const m = M.get(k), b = B.get(k);
    if (!m || m.addr === t.addr || (b && b.addr !== t.addr)) continue;
    if (![...M].some(([x, o]) => x !== k && over(t, o, s))) continue;
    T.set(k, { ...t, addr: m.addr });
    if (b) B.set(k, { ...b, addr: m.addr });
  }
  return { B, M, T, s, keys: [...new Set([...M.keys(), ...T.keys()])] };
}

// what a register is in the merge, no conflict asked: the side's that changed it (both, differently: mine's)
const pick = (b, m, t) => (same(m, b) ? t : m);
const isConflict = (b, m, t) => !same(m, t) && !same(m, b) && !same(t, b);

// the registers in conflict (their keys): both sides changed one differently, or one moved onto another's address
function conflictsOf({ B, M, T, s, keys }) {
  const K = new Set(keys.filter(k => isConflict(B.get(k), M.get(k), T.get(k))));
  const added = k => !B.has(k) && !M.has(k);   // (theirs': it is moved)
  for (;;) {
    const now = keys.map(k => [k, K.has(k) ? M.get(k) : pick(B.get(k), M.get(k), T.get(k))]).filter(([, r]) => r);
    const more = [];
    // (a register in the base, not the same on both sides: Mine or Theirs, one of them where it was)
    const open = k => !K.has(k) && B.has(k) && !same(M.get(k), T.get(k));
    for (let i = 0; i < now.length; i++) for (let j = i + 1; j < now.length; j++) {
      const [x, a] = now[i], [y, b] = now[j];
      if (!over(a, b, s)) continue;
      for (const [k, r, other] of [[x, a, y], [y, b, x]]) if (open(k) && !(added(other) && placed(r, B.get(k), s))) more.push(k);
    }
    if (!more.length) return K;
    for (const k of more) K.add(k);
  }
}

// theirs' added registers (`own`) that do not fit where they are, moved to the next free address: the registers with no
// place left
function place(regs, own, s) {
  const settled = regs.filter(r => !own.has(r)), late = [], full = [];
  const free = r => fits(r, s) && !settled.some(o => over(r, o, s));
  const mine = [...own].filter(r => Number.isInteger(r.addr)).sort((a, b) => a.addr - b.addr);
  for (const r of mine) (free(r) ? settled : late).push(r);
  for (const r of late) {
    const from = Math.max(0, Math.ceil(r.addr / s.step) * s.step), at = [];
    for (let a = from; a <= s.last; a += s.step) at.push(a);
    for (let a = 0; a < from; a += s.step) at.push(a);
    const addr = at.find(a => free({ ...r, addr: a }));
    if (addr === undefined) full.push(r); else r.addr = addr;
    settled.push(r);
  }
  return full;
}

/** A three-way merge of register maps (their models; base null: none), as mergeDrawings's: { merged, conflicts, moved:
 *  [{ name, from: '0x10', to: '0x14' }] (the registers whose address in the merge is none their side gave them), errors: [text] (a
 *  register with no free address left: nothing to write) }. */
export function mergeRegmaps(baseIn, mineIn, theirsIn, choices = {}) {
  const mine = normalizeRegmap(mineIn), theirs = normalizeRegmap(theirsIn);
  const base = baseIn && Object.keys(baseIn).length ? normalizeRegmap(baseIn) : { registers: [] };
  // (a map with two registers of one name, which its check refuses: no registers to tell apart, the whole list a choice)
  if (![base, mine, theirs].every(distinct)) return { ...mergeDrawings(base, mine, theirs, choices), moved: [], errors: [] };
  const settings = ({ registers: _, ...rest }) => rest;
  const props = mergeDrawings(settings(base), settings(mine), settings(theirs), choices);
  // (the conflicts asked are the same whatever is chosen: found on mine's bus when the bus is one of them)
  const askedBus = props.conflicts.some(c => c.prop === 'bus') ? mine.bus : props.merged.bus;
  const asked = sides(askedBus, base, mine, theirs), K = conflictsOf(asked);
  const conflicts = [...props.conflicts, ...[...K].map(k => {
    const [b, m, t] = [asked.B.get(k), asked.M.get(k), asked.T.get(k)];
    return { coll: 'registers', key: (m || t).name, base: b ?? null, mine: m ?? null, theirs: t ?? null };
  })];
  const chosen = k => choices[`registers/${(asked.M.get(k) || asked.T.get(k)).name}`] === 'theirs';

  const { B, M, T, s, keys } = props.merged.bus === askedBus ? asked : sides(props.merged.bus, base, mine, theirs);
  const M0 = byKey(mine.registers), T0 = byKey(theirs.registers);
  const registers = [], own = new Set(), taken = new Map();
  for (const k of keys) {
    const [b, m, t] = [B.get(k), M.get(k), T.get(k)];
    const r = K.has(k) ? (chosen(k) ? t : m) : isConflict(b, m, t) ? m : pick(b, m, t);
    if (!r) continue;
    const reg = { ...r }, fromTheirs = r === t && r !== m && !same(r, m);
    registers.push(reg);
    if (fromTheirs && !b) own.add(reg);
    taken.set(reg, { k, was: (fromTheirs || !m ? T0 : M0).get(k)?.addr });
  }
  const full = place(registers, own, s);
  const moved = registers.flatMap(r => {
    const { k, was } = taken.get(r), m = M0.get(k)?.addr, t = T0.get(k)?.addr;
    // (added on both sides, by an earlier merge at another address here: theirs still says the old one)
    if (!B.has(k) && t !== undefined && r.addr === m && t !== m && !K.has(k)) return [{ name: r.name, from: hexByte(t), to: hexByte(m) }];
    return r.addr === m || r.addr === t || full.includes(r) ? [] : [{ name: r.name, from: hexByte(was), to: hexByte(r.addr) }];
  });
  return { merged: normalizeRegmap({ ...props.merged, registers }), conflicts, moved,
    errors: full.map(r => `${r.name}: no free address left in the map for its ${s.size(r)} byte(s), and ${hexByte(r.addr)} is taken`) };
}
