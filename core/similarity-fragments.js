// The fragments of a submission's design (#9244, core/similarity.js compares them): what is left of its sources when their
// names, comments, spacing and order are taken out.
//   code (VHDL, Verilog, C / C++, MicroPython, assembly): every run of RUN tokens in a row; a language's own words are
//     kept, a number is 0, a text "", and the names of a run are numbered as they come in it (q <= q + 1 is
//     1 <= 1 + 0), so a renamed copy has the same runs, and one whose declarations moved, all but those at their edges;
//   drawings: every walk of a few steps along the drawing's graph: a state machine's states and transitions, an ASM
//     chart's nodes, a Petri net's places and transitions, a schematic's and a circuit's parts by their nets. No
//     position, name or wire route is read.
// A truth table is left out (its contents are the answer), and so are the simulation's sources, the project's bench and
// the file made from a drawing (the drawing is read). The submission is untrusted: server/similarity.js runs this in a
// process of its own. Isomorphic.
import { VHDL_WORDS, VERILOG_WORDS, SV_WORDS } from './reserved.js';
import { VIEW_RE } from './bench-layout.js';
import { roleOfPath } from './file-kinds.js';
import { netlist } from './schdoc.js';
import { circuitNets } from './circuit-net.js';
import { normalizeCircuit } from './circuit.js';

const RUN = 12;                  // tokens in a run of code
const MAX_TOKENS = 100000;       // of a file: the rest is not read
const MAX_WALKS = 20000;         // of a drawing
const MAX_NET = 8;               // a net with more pins (a clock, a supply) joins no two parts
const words = s => new Set(s.split(/\s+/));

const VHDL = new Set([...VHDL_WORDS, ...words('std_logic std_logic_vector std_ulogic unsigned signed integer natural positive boolean bit bit_vector rising_edge falling_edge to_unsigned to_signed to_integer resize std_logic_vector true false event')]);
const VERILOG = new Set([...VERILOG_WORDS, ...SV_WORDS]);
const C = words(`auto bool break byte case char class const constexpr continue default delete do double else enum extern false float for
goto if inline int long namespace new operator private public register return short signed sizeof static struct switch template this
true typedef typename union unsigned using virtual void volatile while word String uint8_t uint16_t uint32_t int8_t int16_t int32_t
setup loop main pinMode digitalWrite digitalRead analogRead analogWrite millis micros delay Serial HIGH LOW INPUT OUTPUT INPUT_PULLUP`);
const PYTHON = words(`False None True and as assert async await break class continue def del elif else except finally for from global if
import in is lambda nonlocal not or pass raise return try while with yield range len print int str list dict machine Pin`);

const NUM = String.raw`\d[\w.]*`, NAME = String.raw`[A-Za-z_$][\w$]*`, TEXT = String.raw`"(?:[^"\\\n]|\\.)*"?`;
// (a language's comments first: dropped; then what is one token; no group named as a tag of HTML, `text`: test/safe-output.test.js)
const LANGS = {
  VHDL: { ext: /\.(vhd|vhdl)$/i, words: VHDL, fold: true, drop: String.raw`--[^\n]*|/\*[^]*?(?:\*/|$)|\b(?:library|use)\b[^;]*;`,
    token: String.raw`(?<num>'[^'\n]'|\d[\w.#]*|[xXbBoO]"[^"\n]*"?|"[01XZUWLH_-]*")|(?<str>"[^"\n]*"?)|(?<name>[A-Za-z]\w*|\\[^\\\n]*\\?)|<=|>=|=>|:=|/=|\*\*|[^\s]` },
  Verilog: { ext: /\.(v|sv|vh|svh)$/i, words: VERILOG, drop: String.raw`//[^\n]*|/\*[^]*?(?:\*/|$)|${'`'}(?:timescale|default_nettype|include)[^\n]*`,
    token: String.raw`(?<num>(?:\d[\d_]*)?\s?'[sS]?[bBoOdDhH][\w?]+|${NUM}|'[01xz])|(?<str>${TEXT})|(?<name>${NAME})|<<<|>>>|===|!==|<=|>=|==|!=|&&|\|\||<<|>>|[^\s]` },
  'C / C++': { ext: /\.(c|cpp|cc|cxx|h|hpp|ino)$/i, words: C, drop: String.raw`//[^\n]*|/\*[^]*?(?:\*/|$)|#\s*(?:include|pragma)[^\n]*`,
    token: String.raw`(?<num>${NUM}|'(?:[^'\\\n]|\\.)+')|(?<str>${TEXT})|(?<name>${NAME})|<<=|>>=|->|\+\+|--|<=|>=|==|!=|&&|\|\||<<|>>|[-+*/%&|^]=|[^\s]` },
  MicroPython: { ext: /\.py$/i, words: PYTHON, drop: String.raw`#[^\n]*|(?:from\s+\S+\s+)?\bimport\b[^\n]*`,
    token: String.raw`(?<str>"""[^]*?(?:"""|$)|'''[^]*?(?:'''|$)|${TEXT}|'(?:[^'\\\n]|\\.)*'?)|(?<num>${NUM})|(?<name>${NAME})|\*\*|//|<=|>=|==|!=|<<|>>|->|[-+*/%&|^]=|[^\s]` },
  // (a line's first name is its instruction, kept; a label ends in a colon)
  assembly: { ext: /\.(s|asm)$/i, words: new Set(), fold: true, first: true, drop: String.raw`;[^\n]*|//[^\n]*|/\*[^]*?(?:\*/|$)`,
    token: String.raw`(?<eol>\n)|(?<num>[#$]?${NUM})|(?<str>${TEXT})|(?<name>\.?[A-Za-z_][\w.]*)|[^\s]` },
};
const DRAWN = { sch: 'schematic', circ: 'circuit', fsm: 'state diagram', asm: 'ASM chart', pn: 'Petri net' };

/** A code's tokens: a word kept as it is, a name as { name }, a number 0, a text "". */
function tokensOf(text, lang) {
  const l = LANGS[lang], re = new RegExp(`(?<drop>${l.drop})|${l.token}`, 'g'), out = [];
  let first = true;
  for (const m of String(text).matchAll(re)) {
    const g = m.groups;
    if (g.drop !== undefined) continue;
    if (g.eol !== undefined) { first = true; continue; }
    if (g.num !== undefined) out.push('0');
    else if (g.str !== undefined) out.push('""');
    else if (g.name !== undefined) {
      const w = l.fold ? g.name.toLowerCase() : g.name, label = l.first && text[m.index + g.name.length] === ':';
      out.push(l.words.has(w) || (l.first && first && !label) ? w : { name: w });
      if (!label) first = false;
    } else out.push(m[0]);
    if (out.length >= MAX_TOKENS) break;
  }
  return out;
}

/** The tokens as one text, its names numbered as they come. */
function numbered(tokens) {
  const seen = new Map();
  return tokens.map(t => { if (typeof t === 'string') return t; if (!seen.has(t.name)) seen.set(t.name, seen.size + 1); return `$${seen.get(t.name)}`; }).join(' ');
}

/** A text's hash, 53 bits (cyrb53): a fragment is only its hash from here on. */
function hash(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

function codeFragments(text, lang) {
  const t = tokensOf(text, lang), out = new Set();
  for (let i = 0; i + RUN <= t.length; i++) out.add(hash(numbered(t.slice(i, i + RUN))));
  return [...out];
}

// ---------------------------------------------------------------- drawings
const list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const expr = s => tokensOf(String(s ?? ''), 'Verilog');
// outputs, or actions: each one's tokens, in an order of their own
const sorted = lists => lists.map(t => [numbered(t), t]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).flatMap(([, t]) => [...t, ';']);
const outputsOf = o => sorted(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [{ name: k }, '=', ...expr(v)]));

/** The walks of `steps` edges of a graph: nodes: Map id -> tokens; edges: [{ from, to, tokens }]. Each kind of walk counted:
 *  the same one found again is another fragment (a drawing has few kinds of part). */
function walks(nodes, edges, steps) {
  const next = new Map(), count = new Map(), out = [];
  for (const e of edges) if (nodes.has(e.from) && nodes.has(e.to)) { if (!next.has(e.from)) next.set(e.from, []); next.get(e.from).push(e); }
  const add = tokens => { const s = numbered(tokens), n = count.get(s) || 0; count.set(s, n + 1); out.push(hash(`${n} ${s}`)); };
  const walk = (id, left, tokens, from) => {
    if (out.length >= MAX_WALKS) return;
    if (!left) { add(tokens); return; }
    for (const e of next.get(id) || []) if (!from || e.back !== from) walk(e.to, left - 1, [...tokens, '>', ...e.tokens, '>', ...nodes.get(e.to)], e);
  };
  for (const [id, tokens] of nodes) walk(id, steps, tokens, null);
  return out;
}

// parts joined by their nets: an edge from each pin of a net to each other part's on it, both ways
function netWalks(parts, nets) {
  const edges = [];
  for (const pins of nets) {
    const on = pins.filter(p => parts.has(p.part));
    if (on.length > MAX_NET) continue;
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
      const a = { from: on[i].part, to: on[j].part, tokens: [on[i].pin, '-', on[j].pin] }, b = { from: on[j].part, to: on[i].part, tokens: [on[j].pin, '-', on[i].pin] };
      a.back = b; b.back = a;
      edges.push(a, b);
    }
  }
  return walks(parts, edges, 2);
}
// (a gate's I0 and I1 are the same to it)
const pinName = (name, dir) => `${dir}:${String(name).replace(/\d+$/, '')}`;

const GRAPHS = {
  fsm(m) {
    const states = list(m.states), nodes = new Map(states.map(s => [s.id, ['state', ...(s.id === m.initial ? ['first'] : []), ...outputsOf(s.outputs)]]));
    return walks(nodes, list(m.transitions).map(t => ({ from: t.from, to: t.to, tokens: [...expr(t.cond), '/', ...outputsOf(t.outputs)] })), 2);
  },
  asm(m) {
    const nodes = new Map(list(m.nodes).map(n => [n.id, [String(n.type), ...(n.id === m.initial ? ['first'] : []), ...expr(n.cond), ...sorted((Array.isArray(n.actions) ? n.actions : []).map(expr))]]));
    return walks(nodes, list(m.edges).map(e => ({ from: e.from, to: e.to, tokens: [String(e.port ?? '')] })), 3);
  },
  pn(m) {
    const nodes = new Map([...list(m.places).map(p => [p.id, ['place', String(+p.tokens || 0), ...outputsOf(p.outputs)]]),
      ...list(m.transitions).map(t => [t.id, ['transition', ...expr(t.guard), ...outputsOf(t.outputs)]])]);
    return walks(nodes, list(m.arcs).map(a => ({ from: a.from, to: a.to, tokens: [String(a.weight ?? 1), String(a.type ?? a.kind ?? '')] })), 4);
  },
  sch(m) {
    const { nets } = netlist(m);
    const parts = new Map([...list(m.symbols).map(s => [s.id, [s.type === 'module' ? `module ${list(s.params?.ports).map(p => `${p.dir}${p.width}`).sort().join(' ')}` : String(s.type)]]),
      ...list(m.ports).map(p => [`port ${p.id}`, [`port ${p.dir} ${p.width}`]])]);
    const modules = new Set(list(m.symbols).filter(s => s.type === 'module').map(s => s.id));
    return netWalks(parts, [...nets].map(n => n.endpoints.map(e => (e.kind === 'port' ? { part: `port ${e.port}`, pin: '' } : { part: e.sym, pin: modules.has(e.sym) ? `${e.dir}${e.width}` : pinName(e.pin, e.dir) }))));
  },
  circ(m) {
    const c = normalizeCircuit(m), parts = new Map(list(c.parts).filter(p => !/^breadboard/.test(p.type)).map(p => [p.id, [String(p.type)]]));
    return netWalks(parts, circuitNets(c).nets.map(n => n.pins.map(q => ({ part: q.part, pin: pinName(q.name, q.dir) }))));
  },
};

const BENCH_RE = /(^|\/)bench\.circ\.json$/i;

/** The fragments of a submission ({ project, files }: its silinx.json, its files' texts by path): { files: [{ path, kind,
 *  hashes }], unread: [path] } (kind: a language of LANGS or a kind of drawing; unread: a drawing that is not one). */
export function fragmentsOf({ project, files }) {
  const pj = project && typeof project === 'object' ? project : {}, all = files instanceof Map ? files : new Map(Object.entries(files || {}));
  const role = new Map(list(pj.files).map(f => [f.path, f.role])), excluded = new Set(Array.isArray(pj.excluded) ? pj.excluded : []);
  const out = [], unread = [], made = new Set();
  const read = [...all.keys()].filter(p => !/^build\//.test(p) && !excluded.has(p) && (role.get(p) || roleOfPath(p)) !== 'sim').sort();
  for (const p of read) {
    const k = VIEW_RE.exec(p)?.[1].toLowerCase();
    if (!k || BENCH_RE.test(p)) continue;
    try {
      const m = JSON.parse(all.get(p));
      if (m.base === 'hdl') continue;   // (a view of its HDL file: that file is read)
      if (typeof m.generatedFile === 'string') made.add(m.generatedFile);
      if (GRAPHS[k]) out.push({ path: p, kind: DRAWN[k], hashes: GRAPHS[k](m) });
    } catch { unread.push(p); }
  }
  for (const p of read) {
    const lang = made.has(p) ? null : Object.keys(LANGS).find(l => LANGS[l].ext.test(p));
    if (lang) out.push({ path: p, kind: lang, hashes: codeFragments(all.get(p), lang) });
  }
  return { files: out, unread };
}
