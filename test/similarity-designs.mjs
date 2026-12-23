// The similarity tests' designs (#9244, core/similarity.js): solutions of the same exercises made each its own way
// (test/similarity/: a serial transmitter in VHDL, a stopwatch in Verilog, traffic lights in Arduino's C++ and in
// MicroPython; here: a vending machine's state diagrams and ASM charts, a store's Petri nets, a 4-bit adder's gates), all
// written for these tests, and the ways a copy is disguised: renamed, laid out again, its comments others, its
// declarations in another order, a drawing drawn again.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, elaborate } from '../core/compile.js';
import { schematicFromHdl, modulesFromLibrary } from '../core/schdoc-from-hdl.js';

const DIR = new URL('./similarity/', import.meta.url);
const EXT = { vhd: 'vhdl', v: 'verilog', ino: 'cpp', py: 'micropython' };
/** The solutions of an exercise in a language: { name: text } (uart-1.vhd…). */
export const solutions = (stem, ext) => Object.fromEntries(fs.readdirSync(fileURLToPath(DIR)).filter(f => f.startsWith(`${stem}-`) && f.endsWith(`.${ext}`)).sort()
  .map(f => [f, fs.readFileSync(new URL(f, DIR), 'utf8')]));

/** A submission of files { path: text }. */
export const submission = (name, files) => ({ name, project: { name, files: Object.keys(files).filter(p => EXT[p.split('.').pop()]).map(p => ({ path: p, lang: EXT[p.split('.').pop()], role: 'design' })) }, files: new Map(Object.entries(files)) });

// ---------------------------------------------------------------- a code's disguises
/** The names of `map` replaced, whole words, none inside a text of quotes. */
export const renamed = (text, map) => text.replace(/"[^"\n]*"|'\w*'|'\w+|[A-Za-z_]\w*/g, w => (Object.hasOwn(map, w) ? map[w] : w));
/** Its comments others and its lines laid out again (a statement a line, no indentation; Python's kept). */
export function laidOut(text, ext) {
  if (ext === 'py') return text.replace(/#[^\n]*/g, '').replace(/^( +)/gm, '$1$1').replace(/\n\n+/g, '\n').replace(/\n(?=\S)/g, '\n# another part\n');
  const mark = ext === 'vhd' ? '--' : '//';
  const bare = text.replace(ext === 'vhd' ? /--[^\n]*/g : /\/\/[^\n]*|\/\*[^]*?\*\//g, '');
  return bare.replace(/^(?!#)[ \t]+/gm, '').replace(/([^\n;]{12,}?;)[ \t]*(?=[^\n)]*\n)/g, `$1 ${mark} done here\n`).replace(/\n{2,}/g, `\n${mark} ----------\n`);
}
/** Its parts (split at the blank lines between `from` and `to`) in the reverse order. */
export function reordered(text, from, to) {
  const a = text.indexOf(from) + from.length, b = to ? text.lastIndexOf(to) : text.length;
  return `${text.slice(0, a)}\n${text.slice(a, b).split(/\n\s*\n/).filter(s => s.trim()).reverse().join('\n\n')}\n${text.slice(b)}`;
}

// ---------------------------------------------------------------- the drawings
const at = k => ({ x: 100 + 180 * (k % 5), y: 100 + 160 * Math.floor(k / 5) });
const outs = s => Object.fromEntries((s || '').split(' ').filter(Boolean).map(o => { const [k, v = '1'] = o.split('='); return [k, v]; }));

/** A state diagram: states 'NAME out=1 other'; arcs 'A B condition'. */
export function fsm(states, arcs) {
  const ids = new Map(states.map((s, k) => [s.split(' ')[0], `s${k + 1}`]));
  return { version: 1, kind: 'fsm', name: 'vend', lang: 'vhdl', type: 'moore', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, encoding: 'binary', style: '3process',
    inputs: ['c5', 'c10', 'c20', 'cancel', 'taken'].map(name => ({ name, width: 1 })), outputs: ['give', 'back', 'ready'].map(name => ({ name, width: 1, default: '0' })),
    states: states.map((s, k) => ({ id: `s${k + 1}`, name: s.split(' ')[0], ...at(k), outputs: outs(s.slice(s.split(' ')[0].length)) })),
    transitions: arcs.map((a, k) => { const [f, t, ...c] = a.split(' '); return { id: `t${k + 1}`, from: ids.get(f), to: ids.get(t), cond: c.join(' '), outputs: {} }; }), initial: 's1' };
}
// a vending machine at 20 cents, its coins of 5, 10 and 20: by the sum, by the coins with the change apart, with a pause
// between coins
export const FSMS = {
  sum: fsm(['S0 ready', 'S5', 'S10', 'S15', 'SELL give', 'RETURN back'],
    ['S0 S5 c5', 'S0 S10 c10', 'S0 SELL c20', 'S5 S10 c5', 'S5 S15 c10', 'S5 SELL c20', 'S10 S15 c5', 'S10 SELL c10 || c20', 'S15 SELL c5 || c10 || c20', 'S5 RETURN cancel', 'S10 RETURN cancel', 'S15 RETURN cancel', 'SELL S0 taken', 'RETURN S0 taken']),
  change: fsm(['IDLE ready', 'FIVE ready', 'TEN ready', 'FIFTEEN ready', 'EXACT give', 'OVER give back', 'REFUND back'],
    ['IDLE FIVE c5 && !cancel', 'IDLE TEN c10 && !cancel', 'IDLE EXACT c20 && !cancel', 'FIVE REFUND cancel', 'FIVE TEN !cancel && c5', 'FIVE FIFTEEN !cancel && c10', 'FIVE OVER !cancel && c20', 'TEN REFUND cancel', 'TEN FIFTEEN !cancel && c5', 'TEN EXACT !cancel && c10', 'TEN OVER !cancel && c20', 'FIFTEEN REFUND cancel', 'FIFTEEN EXACT !cancel && c5', 'FIFTEEN OVER !cancel && (c10 || c20)', 'EXACT IDLE taken', 'OVER IDLE taken', 'REFUND IDLE taken']),
  pause: fsm(['WAIT0 ready', 'GOT5', 'WAIT5 ready', 'GOT10', 'WAIT10 ready', 'GOT15', 'WAIT15 ready', 'DONE give', 'CLEAR back'],
    ['WAIT0 GOT5 c5', 'WAIT0 GOT10 c10', 'WAIT0 DONE c20', 'GOT5 WAIT5 !c5 && !c10', 'WAIT5 GOT10 c5', 'WAIT5 GOT15 c10', 'WAIT5 DONE c20', 'GOT10 WAIT10 !c5 && !c10', 'WAIT10 GOT15 c5', 'WAIT10 DONE c10 || c20', 'GOT15 WAIT15 !c5 && !c10', 'WAIT15 DONE c5 || c10 || c20', 'WAIT5 CLEAR cancel', 'WAIT10 CLEAR cancel', 'WAIT15 CLEAR cancel', 'DONE WAIT0 taken', 'CLEAR WAIT0 !cancel']),
};

/** An ASM chart: nodes 'id type text' (a state's name and actions after a comma, a decision's condition, an output's
 *  actions); edges 'from to port'. */
export function asm(nodes, edges) {
  return { version: 1, name: 'vend', lang: 'vhdl', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, encoding: 'binary', generics: [],
    inputs: ['c5', 'c10', 'c20', 'taken'].map(name => ({ name, width: 1 })), outputs: [{ name: 'give', width: 1, default: '0' }], registers: [{ name: 'sum', width: 6, init: '0' }],
    nodes: nodes.map((n, k) => { const [id, type, ...r] = n.split(' '), text = r.join(' ').split(',').map(s => s.trim()); return { id, type, ...at(k), ...(type === 'state' ? { name: text[0], actions: text.slice(1) } : type === 'decision' ? { cond: text[0] } : { actions: text }) }; }),
    edges: edges.map((e, k) => { const [from, to, port = 'next'] = e.split(' '); return { id: `e${k + 1}`, from, to, port }; }), initial: nodes[0].split(' ')[0] };
}
export const ASMS = {
  add: asm(['s1 state IDLE', 'd1 decision c5', 'o1 output sum = sum + 5', 'd2 decision c10', 'o2 output sum = sum + 10', 'd3 decision c20', 'o3 output sum = sum + 20', 's2 state TEST', 'd4 decision sum >= 20', 's3 state SELL, give = 1', 'd5 decision taken', 'o4 output sum = 0'],
    ['s1 d1', 'd1 o1 true', 'd1 d2 false', 'o1 s2', 'd2 o2 true', 'd2 d3 false', 'o2 s2', 'd3 o3 true', 'd3 s1 false', 'o3 s2', 's2 d4', 'd4 s3 true', 'd4 s1 false', 's3 d5', 'd5 o4 true', 'd5 s3 false', 'o4 s1']),
  left: asm(['a state START, sum = 20', 'b state COIN', 'c decision c20 || c10 || c5', 'd decision c20', 'e decision c10', 'f decision sum <= 10', 'g output sum = sum - 10', 'h decision sum == 5', 'i output sum = sum - 5', 'j state OUT, give = !taken', 'k decision taken'],
    ['a b', 'b c', 'c d true', 'c b false', 'd j true', 'd e false', 'e f true', 'e h false', 'f j true', 'f g false', 'g b', 'h j true', 'h i false', 'i b', 'j k', 'k a true', 'k j false']),
};

/** A Petri net: places 'id tokens out=1'; transitions 'id guard'; arcs 'from to weight'. */
export function petri(places, transitions, arcs) {
  return { kind: 'petri', version: 1, name: 'store', lang: 'vhdl', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, inputs: ['put', 'get', 'ok'].map(name => ({ name, width: 1 })), outputs: ['full', 'empty', 'busy'].map(name => ({ name, width: 1 })),
    places: places.map((p, k) => { const [id, tokens, ...o] = p.split(' '); return { id, name: id.toUpperCase(), ...at(k), tokens: +tokens, capacity: 4, outputs: outs(o.join(' ')) }; }),
    transitions: transitions.map((t, k) => { const [id, ...g] = t.split(' '); return { id, name: id, ...at(k + places.length), guard: g.join(' '), outputs: {} }; }),
    arcs: arcs.map((a, k) => { const [from, to, w = 1] = a.split(' '); return { id: `a${k + 1}`, from, to, weight: +w }; }) };
}
export const PETRIS = {
  slots: petri(['free 4 empty', 'used 0', 'writer 1', 'writing 0 busy', 'reader 1', 'reading 0 busy'], ['w1 put', 'w2 ok', 'r1 get', 'r2 ok'],
    ['free w1', 'writer w1', 'w1 writing', 'writing w2', 'w2 used', 'w2 writer', 'used r1', 'reader r1', 'r1 reading', 'reading r2', 'r2 free', 'r2 reader']),
  levels: petri(['none 1 empty', 'one 0', 'two 0', 'three 0', 'four 0 full'], ['u1 put && !get', 'u2 put && !get', 'u3 put && !get', 'u4 put && !get', 'd1 get', 'd2 get', 'd3 get', 'd4 get'],
    ['none u1', 'u1 one', 'one u2', 'u2 two', 'two u3', 'u3 three', 'three u4', 'u4 four', 'four d4', 'd4 three', 'three d3', 'd3 two', 'two d2', 'd2 one', 'one d1', 'd1 none']),
};

// a 4-bit adder with its flags, by gates: a ripple of full adders by XOR and AND-OR, one of NANDs alone, a carry look-ahead
const RIPPLE = [0, 1, 2, 3].map(i => `xor x${i}(p${i}, a[${i}], b[${i}]); xor y${i}(s[${i}], p${i}, c${i}); and g${i}(m${i}, a[${i}], b[${i}]); and h${i}(n${i}, p${i}, c${i}); or o${i}(c${i + 1}, m${i}, n${i});`).join('\n');
const NANDS = [0, 1, 2, 3].map(i => `nand t${i}(p${i}, a[${i}], b[${i}]); nand u${i}(q${i}, a[${i}], p${i}); nand v${i}(r${i}, b[${i}], p${i}); nand w${i}(x${i}, q${i}, r${i});
nand k${i}(y${i}, x${i}, c${i}); nand l${i}(z${i}, x${i}, y${i}); nand m${i}(n${i}, c${i}, y${i}); nand o${i}(s[${i}], z${i}, n${i}); nand j${i}(c${i + 1}, p${i}, y${i});`).join('\n');
const AHEAD = `${[0, 1, 2, 3].map(i => `or i${i}(p${i}, a[${i}], b[${i}]); and j${i}(g${i}, a[${i}], b[${i}]); xor k${i}(h${i}, a[${i}], b[${i}]); xor l${i}(s[${i}], h${i}, c${i});`).join('\n')}
and m1(t10, p0, c0); or n1(c1, g0, t10); and m2(t20, p1, g0); and m3(t21, p1, p0, c0); or n2(c2, g1, t20, t21); and m4(t30, p2, g1); and m5(t31, p2, p1, g0); and m6(t32, p2, p1, p0, c0); or n3(c3, g2, t30, t31, t32);
and m7(t40, p3, g2); and m8(t41, p3, p2, g1); and m9(t42, p3, p2, p1, g0); and m0(t43, p3, p2, p1, p0, c0); or n4(c4, g3, t40, t41, t42, t43);`;
/** The adders' gates, drawn: { ripple, nands, ahead } (.sch.json). */
export async function adders() {
  const out = {};
  for (const [name, body] of Object.entries({ ripple: RIPPLE, nands: NANDS, ahead: AHEAD })) {
    const text = `module add4(input [3:0] a, input [3:0] b, input c0, output [3:0] s, output c4);\n${body}\nendmodule\n`, src = [{ path: 'add4.v', lang: 'verilog', text }];
    const lib = compile(src);
    out[name] = await schematicFromHdl(elaborate(lib, 'add4').top, { sources: { 'add4.v': text }, modules: modulesFromLibrary(lib, { sources: { 'add4.v': text } }), lang: 'verilog' });
  }
  return out;
}

/** A drawing drawn again: every object another id, another place and another name, and in another order. */
export function redrawn(m) {
  const ids = new Map(), out = structuredClone(m);
  const lists = ['states', 'transitions', 'nodes', 'edges', 'places', 'arcs'].filter(k => out[k]);
  let n = 40;
  for (const k of lists) for (const o of out[k]) { ids.set(o.id, `z${n += 3}`); }
  for (const k of lists) {
    for (const o of out[k]) {
      o.id = ids.get(o.id);
      if (o.from) { o.from = ids.get(o.from); o.to = ids.get(o.to); }
      if (o.name) o.name = `Q_${o.id}`;
      if (o.x !== undefined) { const x = o.x; o.x = 1300 - o.y; o.y = 40 + x; }
      if (o.bend !== undefined) o.bend = -o.bend;
    }
    out[k].reverse();
  }
  if (out.initial) out.initial = ids.get(out.initial);
  out.description = 'my own';
  return out;
}
