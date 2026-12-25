// Silinx - an example's top made for another board (#3710): the examples take the board's clock as a generic, CLK_HZ
// (their timing generics default from it: TICK := CLK_HZ, REFRESH := CLK_HZ / 1000…), and the level of its buttons and
// switches as BTN_LOW and SW_LOW (true: they read '0' when pressed or on, as the Numato boards' do), the level of its
// LEDs as LED_LOW (true: an LED lights at '0', as the Tang Nano 20K's own do, #8481), and the level of its
// 7-segment display's digit enables as AN_LOW (true: a digit is on at '0', as the Basys2's is; false on the EDGE
// Spartan 6, #3884), and how many of the board's own LEDs an example's `led` is on, LED_COUNT (blinky's moving light turns
// back at the last one, #10321). A project made from an example for another board than the example's gets them written as the
// defaults of its top's generics, from the board's pin table: its clock's period, the activeLow of its buttons,
// switches and LEDs, the activeHigh of its digit enables. Shared by the server's New
// Project (server/projects.js), the browser edition's (web/js/project-store.js) and the tests' example projects.
//
// Isomorphic ES module (browser + Node), no DOM.
import { boardAutoAssign, periodNs } from '../packages/silinx-fpga/src/parts.js';
import { definesUnit } from './hdl-defines.js';

// a board resource by its name, else the first of its group (as boardAutoAssign finds a port's: Numato's "dip")
const resourceOf = (resources, name, group) => resources.find(r => r.name === name) || resources.find(r => r.group === group) || null;

/** The values of a board (resolveBoard's { resources }): { CLK_HZ, BTN_LOW, SW_LOW, LED_LOW, AN_LOW }, each only when the board has
 *  the resource (a board with no clock has no CLK_HZ). */
export function boardGenericValues(resolved) {
  const res = resolved?.resources || [];
  const out = {};
  const clk = resourceOf(res, 'clk', 'Clock');
  // (in whole kHz: the iCEBreaker's 83.333 ns is 12 MHz)
  if (clk) out.CLK_HZ = Math.round(1e6 / periodNs(clk.extra?.period || '20 ns')) * 1000;
  // (a header's resource that the board's own parts come first in, `first`: theirs, as a top with the generic takes them,
  // #8481, packages/silinx-fpga/src/ucf.js boardAutoAssign)
  const own = r => (r?.first && res.find(x => x.name === r.first)) || r;
  const btn = own(resourceOf(res, 'btn', 'Buttons')), sw = own(resourceOf(res, 'sw', 'Switches'));
  if (btn) out.BTN_LOW = !!btn.extra?.activeLow;
  if (sw) out.SW_LOW = !!sw.extra?.activeLow;
  const led = own(resourceOf(res, 'led', 'LEDs'));
  if (led) out.LED_LOW = !!led.extra?.activeLow;
  // (the digit enables: active low unless the board says activeHigh, #3884)
  const an = res.find(r => r.name === 'an');
  if (an) out.AN_LOW = !an.extra?.activeHigh;
  return out;
}

// a value as the language writes it: 100_000_000 (VHDL, the examples' style), 100000000 (Verilog); true / 1
const literal = (v, lang) => (typeof v === 'boolean' ? (lang === 'verilog' ? (v ? '1' : '0') : String(v))
  : lang === 'verilog' ? String(v) : String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '_'));
// a literal's value: 50_000_000 -> 50000000, true -> true, 1 / 0 (a Verilog flag) as written; null: not a literal
const valueOf = (text) => {
  const t = text.trim().toLowerCase();
  if (t === 'true' || t === 'false') return t === 'true';
  return /^\d[\d_]*$/.test(t) ? Number(t.replace(/_/g, '')) : null;
};

/** How many of an example's eight LEDs, `led<0>` up, its moving light has on the board (#10321), as boardAutoAssign places
 *  them: the board's own when they are four or more; with fewer, all eight where its headers take the others (a
 *  breadboard's, which its bench gets: core/board-example-bench.js, #10324), else those it has; undefined with no LEDs. */
export function boardLedCount(resolved) {
  const res = resolved?.resources || [], led = resourceOf(res, 'led', 'LEDs');
  const own = (led?.first && res.find(r => r.name === led.first)) || led;
  if (!own) return undefined;
  const n = Math.min(own.pins.length, 8);
  // (a header with no room for the others, the OrangeCrab's: its own three alone, #9792)
  return n < 4 && (own !== led ? led.pins.length > own.pins.length : res.some(r => r.group === 'Headers')) ? 8 : n;
}
// the width of an input port as a top's text declares it (`sw : in STD_LOGIC_VECTOR (3 downto 0)`, `input wire [1:0] sw`; a
// scalar's 1), or 0: none of that name
function inputWidth(f, name) {
  const verilog = f.lang === 'verilog', text = String(f.text).replace(verilog ? /\/\/.*|\/\*[^]*?\*\//g : /--.*/g, '');
  const m = verilog ? new RegExp(`\\binput\\b(?:\\s+(?:wire|logic|reg))?\\s*(?:\\[\\s*(\\d+)\\s*:\\s*(\\d+)\\s*\\])?\\s*${name}\\b`).exec(text)
    : new RegExp(`\\b${name}\\s*:\\s*in\\s+\\w+(?:\\s*\\(\\s*(\\d+)\\s+(?:downto|to)\\s+(\\d+)\\s*\\))?`, 'i').exec(text);
  return !m ? 0 : m[1] === undefined ? 1 : Math.abs(m[1] - m[2]) + 1;
}
/** Whether the switches of the top in the file `f` ({ lang, text }) read '0' when on, on a board with no switches: its `sw` goes on
 *  the buttons its `btn` leaves (boardAutoAssign, by direction), and has the first one's level (the iCEBreaker + VGA's BTN_N,
 *  active low, under a top with three buttons, #10607). undefined: the board has switches, or the top or it nothing there. */
export function switchOnButtonLow(resolved, f) {
  const res = resolved?.resources || [], sw = f ? inputWidth(f, 'sw') : 0;
  if (!sw || resourceOf(res, 'sw', 'Switches')) return undefined;
  const bus = (name, width) => ({ name, dir: 'in', width, msb: width - 1, lsb: 0 }), btn = inputWidth(f, 'btn');
  const { assignments } = boardAutoAssign([bus('sw', sw), ...(btn ? [bus('btn', btn)] : [])], { resources: res }, { byDirection: true, generics: ['BTN_LOW', 'SW_LOW'] });
  const loc = assignments['sw<0>']?.loc, on = loc && res.find((r) => r.pins.includes(loc));
  return on ? !!on.extra?.activeLow : undefined;
}
// what a top (its file `f`) takes of a board: its clock and levels, its LEDs
const topValues = (resolved, f) => {
  const n = boardLedCount(resolved), sw = switchOnButtonLow(resolved, f);
  return { ...boardGenericValues(resolved), ...(sw === undefined ? {} : { SW_LOW: sw }), ...(n ? { LED_COUNT: n } : {}) };
};

/** The text of a top with these generics' defaults (values: { NAME: number | boolean }), for the generics it declares
 *  with a literal default (VHDL `NAME : integer := 50_000_000`, Verilog `parameter NAME = 50000000`); a default already
 *  of that value is kept as written. Returns { text, changed: [NAME], before: { NAME: value } (the changed ones'), kept:
 *  { NAME: text } (those whose default is no literal, left as they are) }. */
export function setGenericDefaults(text, lang, values) {
  const changed = [], before = {}, kept = {};
  let out = String(text);
  for (const [name, v] of Object.entries(values)) {
    // the default: one word (a literal: 50_000_000, true, 0), the spaces after it, what ends it (; , ) or nothing), the
    // spaces after that (before a comment)
    const re = lang === 'verilog'
      ? new RegExp(`(\\bparameter\\s+(?:integer\\s+)?${name}\\s*=\\s*)([^\\s,;)]+)([ \\t]*)([,)]*)([ \\t]*)`)
      : new RegExp(`(\\b${name}\\s*:\\s*(?:integer|natural|positive|boolean)\\s*:=\\s*)([^\\s,;)]+)([ \\t]*)([;)]*)([ \\t]*)`, 'i');
    const m = re.exec(out);
    if (!m) continue;
    const was = valueOf(m[2]);
    const same = typeof v === 'boolean' ? was === v || was === (v ? 1 : 0) : was === v;
    if (was === null) kept[name] = m[2];   // (an expression, another generic: not a literal)
    if (was === null || same) continue;
    before[name] = was;
    // (the comments after it kept in their column: the spaces after its end, or else before it, take the difference)
    const lit = literal(v, lang), d = m[2].length - lit.length;
    let [ws1, ws2] = [m[3], m[5]];
    if (ws2) ws2 = ' '.repeat(Math.max(1, ws2.length + d));
    else if (ws1) ws1 = ' '.repeat(Math.max(1, ws1.length + d));
    out = out.slice(0, m.index) + m[1] + lit + ws1 + m[4] + ws2 + out.slice(m.index + m[0].length);
    changed.push(name);
  }
  return { text: out, changed, before, kept };
}

/** The file of sources ([{ path, lang, text }]) that declares the top (an entity or a module of that name), or null. */
export function topFileOf(sources, top) {
  const t = String(top || '').replace(/[^\w$]/g, '');
  if (!t) return null;
  return sources.find(s => definesUnit(s.text, t, s.lang === 'verilog' ? 'verilog' : 'vhdl')) || null;
}

/** The top's file with the board's values (resolveBoard's result), or null when nothing changes: { path, lang, text,
 *  changed: [NAME], values: { NAME: value } (the changed ones) }. */
export function topForBoard(sources, top, resolved) {
  const f = topFileOf(sources, top);
  if (!f || !resolved) return null;
  const all = topValues(resolved, f);
  const { text, changed } = setGenericDefaults(f.text, f.lang, all);
  return changed.length ? { path: f.path, lang: f.lang, text, changed, values: Object.fromEntries(changed.map(n => [n, all[n]])) } : null;
}

/** What a change of board (`was` to `now`, resolveBoard's results; was null: none before) does to the values the user wrote in a top's
 *  generics, a warning each (#9804): a value that was not the old board's, overwritten; a default that is no literal, kept,
 *  the new board's value beside it. */
export function handWrittenLines(sources, top, was, now) {
  const f = topFileOf(sources, top);
  if (!f || !now) return [];
  const old = topValues(was, f), next = topValues(now, f), r = setGenericDefaults(f.text, f.lang, next), say = (v) => literal(v, f.lang);
  const same = (n) => (typeof old[n] === 'boolean' ? r.before[n] === old[n] || r.before[n] === (old[n] ? 1 : 0) : r.before[n] === old[n]);
  return [...r.changed.filter((n) => !same(n)).map((n) => `WARNING: ${f.path}: ${n} was ${say(r.before[n])}${n in old ? `, not the ${was.board?.name ?? was.name}'s ${say(old[n])}` : ''}: it is now the ${now.board?.name ?? now.name}'s, ${say(next[n])}.`),
    ...Object.entries(r.kept).map(([n, text]) => `WARNING: ${f.path}: ${n} is ${text}, kept as written: the ${now.board?.name ?? now.name}'s is ${say(next[n])}.`)];
}

/** The console's line of a top made for a board (topForBoard's result): its generics' new defaults. */
export function topForBoardText(r, boardName) {
  const parts = ['clock', 'inputs', ...(r.changed.some(n => /^LED_/.test(n)) ? ['LEDs'] : []), ...(r.changed.includes('AN_LOW') ? ['display'] : [])];
  const what = `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  return `${r.path}: ${r.changed.map(n => `${n} = ${literal(r.values[n], r.lang)}`).join(', ')}, the ${boardName}'s ${what} (the defaults of its generics).`;
}
