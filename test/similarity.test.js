// The similarity of a class's submissions (#9244, core/similarity-fragments.js, core/similarity.js): solutions of the same
// exercise made each its own way are never a pair; each one's copies are, renamed, laid out again, in another order, a
// drawing drawn again, a part of it changed; the starter's lines and those most of the class has do not count; a design
// too small to tell is said, and is in no pair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fragmentsOf } from '../core/similarity-fragments.js';
import { compareSubmissions, similarityCsv, similarityText, isSimilarity, leastOf, THRESHOLD } from '../core/similarity.js';
import { starterProject } from '../core/grade-package.js';
import { beautifySheet } from '../core/schbeautify-sheet.js';
import { compile } from '../core/compile.js';
import { solutions, submission, renamed, laidOut, reordered, redrawn, FSMS, ASMS, PETRIS, adders } from './similarity-designs.mjs';
import { BREADBOARD_CIRC, COUNTER_V, COUNTER_VHD, counterExercise } from './grade-fixtures.mjs';

const read = s => ({ name: s.name, ...fragmentsOf(s) });
const one = (name, path, text) => read(submission(name, { [path]: text }));
const drawn = (name, kind, m) => one(name, `src/x.${kind}.json`, JSON.stringify(m));
const names = r => r.pairs.map(p => `${[p.a, p.b].sort().join(' ')}`).sort();
const CODE = [['uart', 'vhd', 6], ['watch', 'v', 5], ['lights', 'ino', 4], ['lights', 'py', 3]];

test('#9244 the solutions of an exercise written each its own way: none a pair, the closest far below the threshold; they compile', () => {
  for (const [stem, ext, n] of CODE) {
    const all = Object.entries(solutions(stem, ext)).map(([f, t]) => one(f, `src/${stem}.${ext}`, t));
    assert.equal(all.length, n, stem);
    const r = compareSubmissions(all);
    assert.deepEqual([r.pairs, r.small, r.failed, r.compared], [[], [], [], n], `${stem}.${ext}`);
    // (how far: the largest similarity of two)
    let most = 0;
    for (const a of all) for (const b of all) if (a !== b) { const x = new Set(a.files[0].hashes), y = new Set(b.files[0].hashes); most = Math.max(most, 100 * [...x].filter(h => y.has(h)).length / Math.min(x.size, y.size)); }
    assert.ok(most < THRESHOLD / 2, `${stem}.${ext}: ${most}`);
  }
  for (const [stem, ext, lang] of [['uart', 'vhd', 'vhdl'], ['watch', 'v', 'verilog']]) for (const [f, text] of Object.entries(solutions(stem, ext))) assert.deepEqual(compile([{ path: f, lang, text }]).errors, [], f);
});

// each solution's own names replaced
const NAMES = {
  'uart-1.vhd': ['rtl', 'state_t', 'IDLE', 'START_BIT', 'DATA_BITS', 'STOP_BIT', 'state', 'next_state', 'baud', 'idx', 'reg', 'tick'],
  'uart-6.vhd': ['rtl', 'phase_t', 'READY', 'HEAD', 'BODY_BITS', 'TAIL', 'phase', 'clocks', 'nbit', 'shreg', 'main'],
  'watch-1.v': ['digit', 'MAX', 'q', 'carry', 'en', 'div', 'second', 'c0', 'c1', 'c2', 'c3', 'zero', 'd0', 'd1', 'd2', 'd3'],
  'watch-5.v': ['cnt', 'su', 'st', 'mu', 'mt', 'tick', 'su_end', 'st_end', 'mu_end', 'mt_end'],
  'lights-1.ino': ['RED', 'YELLOW', 'GREEN', 'WALK', 'BUTTON', 'State', 'CARS', 'SLOW', 'STOP', 'PEOPLE', 'state', 'since', 'asked', 'go', 's', 't'],
  'lights-4.ino': ['greenPin', 'yellowPin', 'redPin', 'walkPin', 'buttonPin', 'seconds', 'crossing', 'lastSecond', 'pressed', 'walking'],
  'lights-1.py': ['STATES', 'lamps', 'button', 'name', 'since', 'asked', 'values', 'wait', 'following', 'lamp', 'value'],
  'lights-2.py': ['green', 'yellow', 'red', 'walk', 'btn', 'cars_go', 'cars_stop', 'people_go'],
};
const PARTS = { 'uart-1.vhd': ['begin\n  tick', '\nend architecture'], 'watch-5.v': ['wire mu_end', '\nendmodule'], 'lights-1.ino': ['asked = false;\n', ''], 'lights-2.py': ['PULL_UP)\n', '\ncars_go()\nwhile'] };
// some statements changed, as one who hides a copy would
const EDITS = {
  'uart-6.vhd': [[`tx <= '1';\n            busy <= '0';\n            clocks`, `busy <= '0';\n            tx <= '1';\n            clocks`], ['nbit <= 0;\n            if', 'if'], [`shreg <= '0' & shreg(7 downto 1);`, `shreg <= shreg(0) & shreg(7 downto 1);`]],
  'watch-5.v': [[`if (rst || clear) su`, `if (clear | rst) su`], [`(tick) cnt <= 26'd0;\n      else cnt <= cnt + 26'd1;`, `(!tick) cnt <= cnt + 1;\n      else cnt <= 0;`]],
  'lights-1.ino': [['asked && t > 5000', 't >= 5000 && asked'], ['if (digitalRead(BUTTON) == LOW) asked = true;', 'asked |= !digitalRead(BUTTON);']],
};

test('#9244 a disguised copy is found among the solutions, and it alone: renamed, laid out again, its parts in another order, some statements changed', () => {
  const kinds = { vhd: 'VHDL', v: 'Verilog', ino: 'C / C++', py: 'MicroPython' };
  for (const [stem, ext] of CODE) {
    const all = solutions(stem, ext);
    for (const f of Object.keys(all)) {
      const own = NAMES[f] ? Object.fromEntries(NAMES[f].map((n, k) => [n, `my${k}_${n.length}`])) : {};
      const copies = { renamed: renamed(all[f], own), laid: laidOut(all[f], ext) };
      if (PARTS[f]) copies.reordered = laidOut(renamed(reordered(all[f], ...PARTS[f]), own), ext);
      if (EDITS[f]) copies.edited = laidOut(renamed(EDITS[f].reduce((t, [a, b]) => { assert.ok(t.includes(a), `${f}: ${a}`); return t.replace(a, b); }, all[f]), own), ext);
      for (const [how, text] of Object.entries(copies)) {
        if (how !== 'renamed' || NAMES[f]) assert.notEqual(text, all[f], `${f} ${how}`);
        const r = compareSubmissions([...Object.entries(all).map(([n, t]) => one(n, `src/${stem}.${ext}`, t)), one('copy', `mine/other.${ext}`, text)]);
        assert.deepEqual(names(r), [`copy ${f}`], `${f} ${how}: ${JSON.stringify(r.pairs.map(p => [p.a, p.b, p.score]))}`);
        const [p] = r.pairs;
        assert.equal(p.kind, kinds[ext]);
        assert.ok(p.score >= (how === 'renamed' || how === 'laid' ? 100 : 80), `${f} ${how}: ${p.score}`);
        assert.deepEqual(p.files, [{ a: `src/${stem}.${ext}`, b: `mine/other.${ext}`, score: p.score }]);
      }
    }
  }
});

test('#9244 drawings: a state diagram, an ASM chart, a Petri net and a schematic drawn again are found; other solutions are not', async () => {
  for (const [kind, set, said] of [['fsm', FSMS, 'state diagram'], ['asm', ASMS, 'ASM chart'], ['pn', PETRIS, 'Petri net']]) {
    const all = Object.entries(set).map(([n, m]) => drawn(n, kind, m));
    assert.deepEqual(compareSubmissions(all).pairs, [], kind);
    for (const [n, m] of Object.entries(set)) {
      const r = compareSubmissions([...all, drawn('copy', kind, redrawn(m))]);
      assert.deepEqual(r.pairs, [{ a: n, b: 'copy', kind: said, score: 100, files: [{ a: `src/x.${kind}.json`, b: `src/x.${kind}.json`, score: 100 }] }]);
    }
  }
  // (one condition written otherwise: still found)
  const m = redrawn(FSMS.change), t = m.transitions.find(x => x.cond === '!cancel && c5');
  t.cond = 'c5 & ~cancel';
  const [p] = compareSubmissions([drawn('change', 'fsm', FSMS.change), drawn('copy', 'fsm', m)]).pairs;
  assert.ok(p.score >= THRESHOLD && p.score < 100, String(p.score));
  // schematics: laid out again by Rearrange Schematic, its symbols and wires renumbered
  const sch = await adders(), all = Object.entries(sch).map(([n, d]) => drawn(n, 'sch', d));
  assert.deepEqual([compareSubmissions(all).pairs, compareSubmissions(all).compared], [[], 3]);
  for (const [n, d] of Object.entries(sch)) {
    const c = structuredClone(d);
    c.symbols.forEach((s, k) => { s.id = `S${900 - k}`; s.name = `g${k}`; });
    c.symbols.reverse();
    c.wires = c.wires.reverse().map((w, k) => ({ ...w, id: `W${700 + k}` }));
    await beautifySheet(c);
    assert.notDeepEqual(c.symbols.map(s => [s.x, s.y]), d.symbols.map(s => [s.x, s.y]).reverse(), n);
    const r = compareSubmissions([...all, drawn('copy', 'sch', c)]);
    assert.deepEqual([names(r), r.pairs[0].score], [[[n, 'copy'].sort().join(' ')], 100]);
  }
});

test('#9244 a circuit: moved on its breadboards, its parts and wires renumbered, it is found; another circuit of the same parts, wired otherwise, is not', () => {
  const m = JSON.parse(BREADBOARD_CIRC), c = structuredClone(m), ids = new Map(m.parts.map((p, k) => [p.id, `Z${50 - k}`]));
  for (const p of c.parts) { p.id = ids.get(p.id); p.x += 3; p.y += 40; if (p.label) p.label = `my ${p.id}`; }
  for (const w of c.wires) { w.points = w.points.map(([x, y]) => [x + 3, y + 40]).reverse(); w.color = 'blue'; }
  c.parts.reverse(); c.wires = c.wires.reverse().map((w, k) => ({ ...w, id: `w${200 + k}` }));
  // (the other one: the signals' wires, those not of the supplies' colours, each to the next one's end)
  const o = structuredClone(m), signals = o.wires.filter(w => !['red', 'black'].includes(w.color)), ends = signals.map(w => w.points.at(-1));
  signals.forEach((w, k) => { w.points = [w.points[0], ends[(k + 1) % ends.length]]; });
  const circ = (n, x) => drawn(n, 'circ', x), r = compareSubmissions([circ('ana', m), circ('eva', o), circ('rui', c)]);
  assert.equal(r.compared, 3);
  assert.deepEqual(r.pairs.map(p => [p.a, p.b, p.kind, p.score]), [['ana', 'rui', 'circuit', 100]]);
});

test('#9244 what is read: a drawing in place of its generated file; no truth table, test bench, bench, build/ or excluded file; a drawing that is not one', () => {
  const vhd = solutions('uart', 'vhd')['uart-1.vhd'];
  const s = submission('x', { 'src/v.fsm.json': JSON.stringify({ ...FSMS.sum, generatedFile: 'src/v.vhd' }), 'src/v.vhd': vhd, 'src/old.vhd': vhd, 'sim/tb_v.vhd': vhd, 'src/bench2.vhd': vhd, 'build/v.vhd': vhd,
    'src/t.bool.json': JSON.stringify({ generatedFile: 'src/t.vhd' }), 'src/t.vhd': vhd, 'src/h.asm.json': JSON.stringify({ ...ASMS.add, base: 'hdl', generatedFile: 'src/top.vhd' }), 'src/top.vhd': vhd,
    'bench/bench.circ.json': '{"parts":[]}', 'src/bad.sch.json': '{', 'notes.txt': 'x' });
  s.project.excluded = ['src/old.vhd'];
  s.project.files = s.project.files.filter(f => f.path !== 'sim/tb_v.vhd');   // (listed in no role: its folder's)
  s.project.files.find(f => f.path === 'src/bench2.vhd').role = 'sim';
  const r = fragmentsOf(s);
  assert.deepEqual([r.files.map(f => [f.path, f.kind]), r.unread], [[['src/v.fsm.json', 'state diagram'], ['src/top.vhd', 'VHDL']], ['src/bad.sch.json']]);
  assert.deepEqual(fragmentsOf({ project: null, files: { 'main.s': 'loop: ldi r16, 1 ; one\n out PORTB, r16\n rjmp loop\n' } }).files.map(f => [f.kind, f.hashes.length]), [['assembly', 1]]);
});

test('#9244 a small design, or one that is the starter still, is too small to tell: said, in no pair', () => {
  const ex = counterExercise(), starters = ['vhdl', 'verilog'].flatMap(lang => { const f = starterProject(ex, { lang }); return fragmentsOf({ project: JSON.parse(f.get('silinx.json')), files: f }).files; });
  const r = compareSubmissions([one('ana', 'src/c.v', COUNTER_V), one('rui', 'src/c.v', COUNTER_V), one('eva', 'src/c.vhd', COUNTER_VHD), one('joe', 'src/c.vhd', COUNTER_VHD), { name: 'zoe', error: 'no Silinx project (silinx.json not found)' }], { starters });
  assert.deepEqual(r, { threshold: 60, compared: 0, pairs: [], small: ['ana', 'rui', 'eva', 'joe'], failed: [{ submission: 'zoe', reason: 'no Silinx project (silinx.json not found)' }] });
  assert.deepEqual([leastOf('VHDL'), leastOf('state diagram'), leastOf('schematic')], [100, 20, 150]);
});

test('#9244 the starter\'s lines do not count, given or not: in a class of ten, what more than half of it has; five copies in it are still found', () => {
  const given = solutions('watch', 'v')['watch-5.v'], all = solutions('uart', 'vhd');
  // (ten students: the starter's module in each, and each its own transmitter, but five who have the same)
  const mine = [...Object.values(all), ...Array(4).fill(all['uart-6.vhd'])], subs = mine.map((t, k) => read(submission(`s${k}`, { 'src/given.v': given, 'src/mine.vhd': t })));
  const five = ['s5 s6', 's5 s7', 's5 s8', 's5 s9', 's6 s7', 's6 s8', 's6 s9', 's7 s8', 's7 s9', 's8 s9'];
  const r = compareSubmissions(subs);
  assert.deepEqual([names(r), r.pairs[0].kind, r.pairs[0].files], [five, 'VHDL', [{ a: 'src/mine.vhd', b: 'src/mine.vhd', score: 100 }]]);
  // (three students: too few to tell what is common: the starter given takes it out)
  const three = subs.slice(0, 3);
  assert.deepEqual(names(compareSubmissions(three)), ['s0 s1', 's0 s2', 's1 s2']);
  assert.deepEqual(names(compareSubmissions(three, { starters: one('start', 'src/given.v', given).files })), []);
});

test('#9244 the text, in English and Portuguese, and the CSV: a hint, not a verdict; a name a spreadsheet would run is escaped; a similarity read back is checked', () => {
  const f = solutions('watch', 'v'), sch = one('=x', 'src/w.v', f['watch-4.v']);
  const r = compareSubmissions([one('ana', 'src/w.v', f['watch-4.v']), sch, one('rui', 'src/w.v', f['watch-2.v']), one('eva', 'src/c.v', COUNTER_V), { name: 'zoe', error: 'no such file or folder' }]);
  assert.equal(similarityText(r), `Similar submissions: a hint to look at, not a verdict (a common source, or work done together, gives the same)
  ana and =x: 100% (Verilog)
      src/w.v ~ src/w.v (100%)
Too small to tell: eva
Not compared: zoe (no such file or folder)
`);
  assert.equal(similarityText({ ...r, pairs: [], small: [], failed: [] }, 'pt'), `Submissões parecidas: uma pista para ver, não um veredicto (uma fonte comum, ou trabalho feito em conjunto, dá o mesmo)
  das 3 submissões comparadas, não há duas 60% parecidas ou mais
`);
  assert.equal(similarityCsv(r), 'submission,similar to,similarity (%),compared,files\nana,"\'=x",100,Verilog,src/w.v ~ src/w.v (100%)\n');
  assert.equal(isSimilarity(JSON.parse(JSON.stringify(r))), true);
  for (const bad of [null, [], {}, { ...r, threshold: '60' }, { ...r, pairs: [{ a: 'x' }] }, { ...r, pairs: [{ ...r.pairs[0], score: 101 }] }, { ...r, pairs: [{ ...r.pairs[0], files: [null] }] }, { ...r, small: [1] }, { ...r, failed: [{ submission: 'x' }] }]) assert.equal(isSimilarity(bad), false, JSON.stringify(bad));
});

test('#9244 a hundred submissions compared in seconds', () => {
  const all = Object.values(solutions('uart', 'vhd'));
  // (each one's own: a hundred designs of some 300 fragments, their last ones another\'s)
  const subs = Array.from({ length: 100 }, (_, k) => one(`s${k}`, 'src/u.vhd', `${all[k % 6]}\n${Array.from({ length: 40 }, (_x, i) => `signal ${'abcdefgh'[i % 8]} : integer range ${'- '.repeat((k * 7 + i * 13) % 17)} ${'+ '.repeat((k * 3 + i) % 11)} 0 to 5;`).join('\n')}`));
  const t = performance.now(), r = compareSubmissions(subs);
  assert.equal(r.compared, 100);
  assert.ok(performance.now() - t < 5000);
});
