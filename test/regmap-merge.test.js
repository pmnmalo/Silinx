// Two versions of a register map merged by their registers (#10555, core/regmap-merge.js, through core/git-resolve.js as
// a pull and Merge Contribution… call it): what one side changed taken; a register both changed differently a conflict
// of that register; two added at one address, or over each other's bytes, theirs moved to the next free address and
// said, on SPI (bytes) and AXI4-Lite (words); an address moved onto a register the other side added or moved a conflict;
// a map with no free address left an error; the bus or the base changed on one side; the merge done again moving nothing.
// Every merge is compared with checkRegmap (no error), and random edits of both sides with the rules themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mergeRegmaps } from '../core/regmap-merge.js';
import { checkRegmap, normalizeRegmap, readRegmap, writeRegmap } from '../core/regmap.js';
import { checkResolved, drawingConflicts, mergeDrawingTexts, resolveConflict } from '../core/git-resolve.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';

const PATH = 'zybo/m.regs.json';
const reg = (name, addr, width = 32, more = {}) => ({ name, addr, width, access: 'rw', reset: 0, ...more });
const axi = (...registers) => normalizeRegmap({ name: 'm', bus: 'axi', registers });
const spi = (...registers) => normalizeRegmap({ name: 'm', bus: 'spi', registers });
const at = m => Object.fromEntries(m.registers.map(r => [r.name, r.addr]));
const ids = r => r.conflicts.map(c => (c.coll ? `${c.coll}/${c.key}` : `.${c.prop}`));
const errors = m => checkRegmap(m).filter(d => d.severity === 'error').map(d => d.message);
// a merge with no conflict: its registers' addresses, its moves; the map checked, no warning either
function clean(base, mine, theirs) {
  const r = mergeRegmaps(base, mine, theirs);
  assert.deepEqual([ids(r), r.errors, checkRegmap(r.merged)], [[], [], []]);
  return r;
}
const copy = (m, fn) => { const c = structuredClone(m); fn(c); return normalizeRegmap(c); };

test('two registers added at one address: theirs at the next free one, said; the issue\'s map (regs-zynq)', async () => {
  const base = readRegmap(fs.readFileSync(new URL('../examples/regs-zynq/zybo/cnt_regs.regs.json', import.meta.url), 'utf8')).regmap;
  const mine = copy(base, m => m.registers.push(reg('ana', 0x10))), theirs = copy(base, m => m.registers.push(reg('rui', 0x10)));
  const r = clean(base, mine, theirs);
  assert.deepEqual(r.moved, [{ name: 'rui', from: '0x10', to: '0x14' }]);
  assert.deepEqual(r.merged, { ...mine, registers: [...mine.registers, reg('rui', 0x14)] });
  // (the other way round, the other one moves; the text written is the editor's)
  assert.deepEqual(clean(base, theirs, mine).moved, [{ name: 'ana', from: '0x10', to: '0x14' }]);
  const t = await resolveConflict(PATH, writeRegmap(base), writeRegmap(mine), writeRegmap(theirs));
  assert.equal(t.text, writeRegmap(r.merged));
  assert.deepEqual(t.moved, r.moved);
});

test('the merged map\'s HDL compiles and elaborates, in VHDL and in Verilog, no warning', () => {
  for (const kind of [axi, spi]) {
    const r = clean(kind(reg('a', 0)), kind(reg('a', 0), reg('ana', 4, 12)), kind(reg('a', 0), reg('rui', 4, 17)));
    for (const lang of ['vhdl', 'verilog']) {
      const lib = compile([{ path: lang === 'vhdl' ? 'm.vhd' : 'm.v', text: generateRegmap(r.merged, { lang }).code }]);
      const d = elaborate(lib, 'm');
      assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map(x => x.message), [], `${r.merged.bus} ${lang}`);
    }
  }
});

test('registers of several bytes, a width of no whole bytes: theirs moved past every byte, one that fits left where it is', () => {
  const a = reg('a', 0, 8);
  // (ana takes 1 to 4; rui, two bytes from 3, over her last two; eva after them both stays)
  const r = clean(spi(a), spi(a, reg('ana', 1, 32)), spi(a, reg('rui', 3, 12), reg('eva', 5, 8)));
  assert.deepEqual([at(r.merged), r.moved], [{ a: 0, ana: 1, rui: 6, eva: 5 }, [{ name: 'rui', from: '0x03', to: '0x06' }]]);
  // (each other's bytes with the addresses apart; one bit takes a byte)
  assert.deepEqual(at(clean(spi(a), spi(a, reg('ana', 2, 1)), spi(a, reg('rui', 1, 17))).merged), { a: 0, ana: 2, rui: 3 });
  // (several of theirs, in their order)
  const two = clean(axi(), axi(reg('p', 0), reg('q', 4)), axi(reg('x', 0), reg('y', 4), reg('z', 12)));
  assert.deepEqual(at(two.merged), { p: 0, q: 4, x: 8, y: 16, z: 12 });
  assert.deepEqual(two.moved, [{ name: 'x', from: '0x00', to: '0x08' }, { name: 'y', from: '0x04', to: '0x10' }]);
});

test('no address left after it: the map\'s first free one; none at all: an error, the texts not merged', async () => {
  const a = reg('a', 0, 8);
  assert.deepEqual(clean(spi(a), spi(a, reg('ana', 127, 8)), spi(a, reg('rui', 127, 8))).moved, [{ name: 'rui', from: '0x7f', to: '0x01' }]);
  const full = Array.from({ length: 31 }, (_, i) => reg(`r${i}`, 4 * i)), base = spi(...full);
  const mine = spi(...full, reg('ana', 124)), theirs = spi(...full, reg('rui', 124, 8));
  const r = mergeRegmaps(base, mine, theirs);
  assert.deepEqual(r.errors, ['rui: no free address left in the map for its 1 byte(s), and 0x7c is taken']);
  assert.deepEqual(r.moved, []);
  await assert.rejects(resolveConflict(PATH, writeRegmap(base), writeRegmap(mine), writeRegmap(theirs)),
    { status: 422, message: `${PATH}: the resolution is not a valid drawing: rui: no free address left in the map for its 1 byte(s), and 0x7c is taken` });
  // (free bytes, but not enough of them side by side)
  const holes = spi(...full.slice(0, 30), reg('p', 121, 8), reg('q', 124, 8));
  assert.deepEqual(mergeRegmaps(holes, copy(holes, m => m.registers.push(reg('ana', 125, 8))), copy(holes, m => m.registers.push(reg('rui', 125, 24)))).errors,
    ['rui: no free address left in the map for its 3 byte(s), and 0x7d is taken']);
});

test('one register changed: taken from the side that changed it; by both alike, none asked; differently, a conflict of that register, Mine or Theirs', async () => {
  const base = axi(reg('a', 0), reg('g', 4)), edit = (name, f) => copy(base, m => Object.assign(m.registers.find(r => r.name === name), f));
  assert.deepEqual(clean(base, edit('a', { width: 8 }), edit('g', { reset: 3 })).merged.registers, [reg('a', 0, 8), reg('g', 4, 32, { reset: 3 })]);
  assert.deepEqual(clean(base, edit('a', { width: 8 }), edit('a', { width: 8 })).merged, edit('a', { width: 8 }));
  assert.deepEqual(clean(base, copy(base, m => m.registers.pop()), base).merged.registers, [reg('a', 0)]);
  const [m, t] = [edit('a', { width: 8 }), edit('a', { width: 16, reset: 1 })], texts = [base, m, t].map(writeRegmap);
  assert.deepEqual(drawingConflicts(PATH, ...texts), { path: PATH, kind: 'regs', conflicts: [{ id: 'registers/a', label: 'registers a', mine: 'changed (width)', theirs: 'changed (reset, width)' }] });
  await assert.rejects(resolveConflict(PATH, ...texts), { status: 400, message: `${PATH}: not every conflict is resolved: registers/a` });
  assert.equal((await resolveConflict(PATH, ...texts, { 'registers/a': 'mine' })).text, texts[1]);
  assert.equal((await resolveConflict(PATH, ...texts, { 'registers/a': 'theirs' })).text, texts[2]);
  // (removed here, changed there; one name added on both sides, their cases aside)
  const gone = mergeRegmaps(base, copy(base, x => x.registers.shift()), edit('a', { reset: 1 }), { 'registers/a': 'theirs' });
  assert.deepEqual([ids(gone), at(gone.merged)], [['registers/a'], { g: 4, a: 0 }]);
  assert.deepEqual(ids(mergeRegmaps(base, copy(base, x => x.registers.push(reg('Go', 8))), copy(base, x => x.registers.push(reg('go', 8, 1))))), ['registers/Go']);
});

test('an address moved, or a register made wider, onto one the other side added or moved: a conflict, every choice checked', async () => {
  const base = axi(reg('a', 0), reg('g', 4)), move = (name, addr, ...more) => copy(base, m => { m.registers.find(r => r.name === name).addr = addr; m.registers.push(...more); });
  const add = r => copy(base, m => m.registers.push(r));
  // mine moved g onto their new one: g mine, theirs moves; g as it was, theirs stays
  const T = [base, move('g', 8), add(reg('rui', 8))].map(writeRegmap);
  assert.deepEqual(drawingConflicts(PATH, ...T).conflicts, [{ id: 'registers/g', label: 'registers g', mine: 'changed (addr)', theirs: 'unchanged' }]);
  const mineB = await resolveConflict(PATH, ...T, { 'registers/g': 'mine' }), theirB = await resolveConflict(PATH, ...T, { 'registers/g': 'theirs' });
  assert.deepEqual([at(mineB.model), mineB.moved], [{ a: 0, g: 8, rui: 12 }, [{ name: 'rui', from: '0x08', to: '0x0c' }]]);
  assert.deepEqual([at(theirB.model), theirB.moved], [{ a: 0, g: 4, rui: 8 }, []]);
  // theirs moved g onto a new one of mine: theirs' g there is refused by the check (mine's is never moved)
  const U = [base, add(reg('ana', 8)), move('g', 8)].map(writeRegmap);
  assert.deepEqual(drawingConflicts(PATH, ...U).conflicts.map(c => [c.id, c.mine, c.theirs]), [['registers/g', 'unchanged', 'changed (addr)']]);
  assert.deepEqual(at((await resolveConflict(PATH, ...U, { 'registers/g': 'mine' })).model), { a: 0, g: 4, ana: 8 });
  await assert.rejects(resolveConflict(PATH, ...U, { 'registers/g': 'theirs' }), { status: 422, message: `${PATH}: the resolution is not a valid drawing: ana and g both at offset 0x08` });
  // both moved one of the old ones to the same place: both a conflict, one side's for both valid
  const both = c => mergeRegmaps(base, move('a', 8), move('g', 8), c);
  assert.deepEqual(ids(both()), ['registers/a', 'registers/g']);
  assert.deepEqual(at(both({ 'registers/a': 'theirs', 'registers/g': 'theirs' }).merged), { a: 0, g: 8 });
  assert.deepEqual(at(both({ 'registers/a': 'mine', 'registers/g': 'mine' }).merged), { a: 8, g: 4 });
  assert.equal(errors(both({ 'registers/a': 'mine', 'registers/g': 'theirs' }).merged).length, 1);
  // made wider (on bytes) over a new one: the same
  const s = spi(reg('a', 0, 8)), wide = mergeRegmaps(s, spi(reg('a', 0, 8), reg('ana', 1, 8)), spi(reg('a', 0, 16)));
  assert.deepEqual(ids(wide), ['registers/a']);
});

test('the merge done again, and a third time: nothing moves again; their later change of a moved register taken at its address here', () => {
  const base = axi(reg('a', 0)), ana = reg('ana', 4), mine = axi(reg('a', 0), ana), theirs = axi(reg('a', 0), reg('rui', 4));
  const one = clean(base, mine, theirs).merged;
  assert.deepEqual(at(one), { a: 0, ana: 4, rui: 8 });
  // a pull's next base is what it took (theirs): silent
  const later = copy(theirs, m => m.registers.push(reg('eva', 8)));
  assert.deepEqual([clean(theirs, one, theirs).merged, clean(theirs, one, theirs).moved], [one, []]);
  const two = clean(theirs, one, later);
  assert.deepEqual([at(two.merged), two.moved], [{ a: 0, ana: 4, rui: 8, eva: 12 }, [{ name: 'eva', from: '0x08', to: '0x0c' }]]);
  const three = clean(later, two.merged, later);
  assert.deepEqual([three.merged, three.moved], [two.merged, []]);
  const wider = clean(theirs, one, axi(reg('a', 0), reg('rui', 4, 8)));
  assert.deepEqual([wider.merged.registers.at(-1), wider.moved], [reg('rui', 8, 8), []]);
  // a contribution's base stays the copy given out: rui where it is here, its copy's old address said again
  for (const again of [one, clean(base, one, theirs).merged]) {
    const r = clean(base, again, theirs);
    assert.deepEqual([r.merged, r.moved], [one, [{ name: 'rui', from: '0x04', to: '0x08' }]]);
  }
  const changed = mergeRegmaps(base, one, axi(reg('a', 0), reg('rui', 4, 8)), { 'registers/rui': 'theirs' });
  assert.deepEqual([ids(changed), changed.merged.registers.at(-1)], [['registers/rui'], reg('rui', 8, 8)]);
});

test('the base address or the bus changed on one side: taken, the registers on the new bus\'s addresses; on both, a conflict', () => {
  const base = axi(reg('a', 0)), theirs = axi(reg('a', 0), reg('rui', 4)), moved = { ...axi(reg('a', 0), reg('ana', 4)), base: 0x43C10000 };
  const r = clean(base, moved, theirs);
  assert.deepEqual([r.merged.base, at(r.merged), r.moved], [0x43C10000, { a: 0, ana: 4, rui: 8 }, [{ name: 'rui', from: '0x04', to: '0x08' }]]);
  assert.deepEqual(ids(mergeRegmaps(base, moved, { ...theirs, base: 0x43C20000 })), ['.base']);
  // SPI to AXI4-Lite here (as the editor does it: on words), a register added there on a byte; then the other way round
  const s = spi(reg('a', 0, 8), reg('g', 1, 8)), words = { ...axi(reg('a', 0, 8), reg('g', 4, 8)) }, more = spi(reg('a', 0, 8), reg('g', 1, 8), reg('rui', 2, 8));
  for (const [m, t] of [[words, more], [more, words]]) {
    const w = clean(s, m, t);
    assert.deepEqual([w.merged.bus, w.merged.base, at(w.merged), w.moved], ['axi', 0x43C00000, { a: 0, g: 4, rui: 8 }, [{ name: 'rui', from: '0x02', to: '0x08' }]]);
  }
  // (both added one: theirs on the word after mine's)
  const both = clean(s, copy(words, m => m.registers.push(reg('ana', 8, 8))), more);
  assert.deepEqual(at(both.merged), { a: 0, g: 4, ana: 8, rui: 12 });
  // AXI4-Lite to SPI: the offsets kept, a register of 4 bytes over a new one of a byte
  assert.deepEqual(at(clean(base, { ...spi(reg('a', 0), reg('ana', 4)) }, theirs).merged), { a: 0, ana: 4, rui: 8 });
  // the bus changed on both sides, differently: asked, and the registers follow the choice
  const c = ch => mergeRegmaps(s, { ...normalizeRegmap({ ...s, bus: 'i2c', address: 0x42 }) }, words, ch);
  assert.deepEqual(ids(c()), ids(c({ '.bus': 'theirs' })), 'the same conflicts asked whatever is chosen');
  assert.ok(ids(c()).includes('.bus'));
  const all = side => Object.fromEntries(ids(c()).map(i => [i, side]));
  assert.deepEqual([c(all('mine')).merged.bus, errors(c(all('mine')).merged)], ['i2c', []]);
  assert.deepEqual([c(all('theirs')).merged, errors(c(all('theirs')).merged)], [words, []]);
});

test('no base (added on both sides); two registers of one name; a map a newer Silinx saved, or no map: not merged by registers', async () => {
  const r = clean(null, axi(reg('a', 0)), axi(reg('g', 0)));
  assert.deepEqual(at(r.merged), { a: 0, g: 4 });
  const twice = mergeRegmaps(axi(), axi(reg('a', 0), reg('A', 4)), axi(reg('g', 0)));
  assert.equal(twice.merged.registers.length > 0, true);
  assert.notDeepEqual([...twice.conflicts, ...errors(twice.merged)], [], 'never merged silently');
  const ok = writeRegmap(axi(reg('a', 0))), newer = JSON.stringify({ ...axi(reg('a', 0)), version: 99 });
  for (const bad of [newer, '{}', 'no', '']) assert.equal(mergeDrawingTexts(PATH, ok, ok, bad), null, bad);
  assert.equal(drawingConflicts(PATH, ok, ok, newer), null);
  await assert.rejects(resolveConflict(PATH, ok, ok, newer), { status: 400 });
  assert.deepEqual(await checkResolved('regs', axi(reg('a', 0), reg('g', 0))), ['g and a both at offset 0x00']);
});

// (the rules on random edits: a seeded sequence, so that a failure is found again)
test('random edits of both sides: with no conflict, a valid map with every register of both; with every choice of one side, a valid one too', () => {
  let seed = 10555;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  let moves = 0, asked = 0, quiet = 0;
  for (let i = 0; i < 3000; i++) {
    const make = rnd(2) ? spi : axi, step = make === axi ? 4 : 1, W = [1, 8, 12, 16, 32];
    const free = (m, width) => { for (;;) { const r = reg('x', step * rnd(24), width); if (!errors({ ...m, registers: [...m.registers.map((o, k) => ({ ...o, name: `n${k}` })), r] }).length) return r.addr; } };
    const grow = (m, name) => { const w = W[rnd(5)]; m.registers.push(reg(name, free(m, w), w)); };
    const base = make();
    for (let k = rnd(4); k > 0; k--) grow(base, `b${k}`);
    const edited = who => {
      const m = structuredClone(base);
      for (let k = rnd(4); k > 0; k--) {
        const r = m.registers[rnd(m.registers.length || 1)], what = rnd(4);
        if (what < 2 || !r) grow(m, `${who}${k}`);
        else if (what === 2) { const rest = { ...m, registers: m.registers.filter(x => x !== r) }; r.addr = free(rest, r.width); } else m.registers.splice(m.registers.indexOf(r), 1);
      }
      return m;
    };
    const mine = edited('m'), theirs = edited('t'), r = mergeRegmaps(base, mine, theirs);
    const say = () => JSON.stringify({ base, mine, theirs, merged: r.merged });
    if (r.conflicts.length) {
      asked++;
      for (const side of ['mine', 'theirs']) {
        const c = mergeRegmaps(base, mine, theirs, Object.fromEntries(ids(r).map(x => [x, side])));
        assert.deepEqual(ids(c), ids(r));
        if (side === 'mine') assert.deepEqual([c.errors, errors(c.merged)], [[], []], say());
      }
      continue;
    }
    quiet++;
    assert.deepEqual([r.errors, errors(r.merged)], [[], []], say());
    moves += r.moved.length;
    for (const x of mine.registers.filter(q => q.name[0] === 'm')) assert.deepEqual(r.merged.registers.find(q => q.name === x.name), x, 'mine\'s added one never moves');
    for (const x of r.moved) assert.match(x.name, /^t/, 'only one theirs added moves');
    // (done again on what it gave: the same)
    assert.deepEqual(mergeRegmaps(theirs, r.merged, theirs).merged, r.merged, say());
    assert.deepEqual(mergeRegmaps(base, r.merged, theirs).merged, r.merged, say());
  }
  assert.ok(moves > 100 && asked > 100 && quiet > 500, `${moves} ${asked} ${quiet}`);
});
