// Silinx - SystemVerilog's interfaces and modports (#8034, phase 6, the maintainer's D6), read by flattening them in the
// sources before they are parsed (compile.js), as the tools that do not elaborate them do (sv2v): every interface's
// signal becomes a signal of its own, named `<instance>.<signal>` (an escaped identifier, \bus.data : the waves and the
// messages say bus.data), so that simulation, synthesis (the flat SystemVerilog Yosys reads is the elaborated design's)
// and every check see plain Verilog. AMD Vivado reads the sources as they are, interfaces included.
//
//   interface bus_if #(parameter W = 8) (input logic clk);   its parameters, its input ports, its signals (a
//     logic [W-1:0] data; logic valid, ready;                 declaration each, no initial value) and its modports;
//     modport master (output data, valid, input ready, clk);  nothing else (an assign, an always, a function, a
//     modport slave (input data, valid, clk, output ready);   clocking block: an error each)
//   endinterface
//
//   module m (bus_if.master b, …)    a port of a modport: one port per signal it lists, `output logic [7:0] \b.data `
//   module m (bus_if b, …)           a port with no modport: every signal, an output when the module assigns it
//                                    (b.x = …, b.x <= …, assign b.x = …), else an input
//   bus_if #(.W(16)) bus (clk);      an instance: its signals declared, its ports assigned from the connections
//   b.data, bus.valid[0]             a signal: \b.data , \bus.valid [0]
//   sub u (.b(bus), .p(bus.slave))   a connection to an interface port: a connection per signal of the port's
//   virtual bus_if[.mp] [#(…)] vif   a virtual interface (#8836): `virtual interface bus_if (logic [7:0] data, …)`, its
//                                    signals' types (a modport's with their directions), the parser's type of it
//   vif = bus; vif = b.master        an instance (or an interface port) as a value: `$__interface("bus_if", \bus.data ,
//                                    …)`, a handle to its signals (the modport's)
//
// A module's interface port takes the interface's parameters' defaults. Every line keeps its number (an interface's
// definition is blanked, a use rewritten on its line), so the messages point at the source.
import { tokenize } from './lexer.js';
// (SystemVerilog's classes, loaded with this module, #8804: sv-interfaces-lazy.js's svClasses)
export * as classes from '../sv-class.js';

const esc = (a, b) => `\\${a}.${b} `;
const DIRS = new Set(['input', 'output', 'inout']);
const OPEN = new Set(['(', '[', '{']), CLOSE = new Set([')', ']', '}']);
// the tokens a module item starts after
const ITEM_START = new Set([';', 'begin', 'end', 'generate', 'endgenerate', 'else']);
// the tokens an assignment's target follows, besides those (a port with no modport: what the module assigns)
const LHS_AFTER = new Set(['assign', ')', ':', 'always_comb', 'always_latch', 'always_ff', 'always', 'initial']);
// what an interface may not hold: its words, said in the error
const iword = (t, v) => t && (t.t === 'id' || t.t === 'kw') && t.v === v;

/** An interface's or a modport's error: { file, line, col, message, severity }. */
const err = (file, t, message) => ({ file, line: t?.line ?? 1, col: t?.col ?? 1, message, severity: 'error' });

// the source text of a token (an escaped identifier's backslash and space included), and where it ends
function tokEnd(src, t) {
  if (t.at == null) return null;
  if (src[t.at] === '\\') { const m = /^\\\S+\s?/.exec(src.slice(t.at)); return t.at + m[0].length; }
  const len = String(t.v).length;
  return src.slice(t.at, t.at + len) === String(t.v) ? t.at + len : null;
}

// the index after the bracket that closes the one at i
function closing(toks, i) {
  let depth = 0;
  for (; i < toks.length; i++) {
    if (OPEN.has(toks[i].v) && toks[i].t === 'op') depth++;
    else if (CLOSE.has(toks[i].v) && toks[i].t === 'op' && --depth === 0) return i + 1;
  }
  return toks.length;
}

// the token lists between top-level commas of toks[a..b)
function split(toks, a, b, sep = ',') {
  const parts = [];
  let depth = 0, start = a;
  for (let i = a; i < b; i++) {
    const t = toks[i];
    if (t.t === 'op' && OPEN.has(t.v)) depth++;
    else if (t.t === 'op' && CLOSE.has(t.v)) depth--;
    else if (depth === 0 && t.t === 'op' && t.v === sep) { parts.push([start, i]); start = i + 1; }
  }
  if (start < b) parts.push([start, b]);
  return parts;
}

const text = (src, toks, a, b) => (a >= b ? '' : src.slice(toks[a].at, tokEnd(src, toks[b - 1])));

/** A declaration's segment toks[a..b): { name, nameAt: its index, dims: the unpacked dimensions' text }. */
function declName(src, toks, a, b) {
  let i = b;
  while (i > a && toks[i - 1].t === 'op' && toks[i - 1].v === ']') {   // (unpacked dimensions after the name)
    let depth = 0, k = i - 1;
    for (; k >= a; k--) { if (toks[k].v === ']') depth++; else if (toks[k].v === '[' && --depth === 0) break; }
    if (k <= a || toks[k - 1].t !== 'id') break;
    i = k;
  }
  const n = i - 1;
  return n >= a && toks[n].t === 'id' ? { name: toks[n].v, nameAt: n, dims: text(src, toks, i, b) } : null;
}

// an interface's definition from toks[i] ('interface'): { iface, next } or errors
function readInterface(file, src, toks, i, errors) {
  const start = toks[i];
  const name = toks[i + 1]?.v;
  const iface = { name, file, params: new Map(), signals: new Map(), ports: [], modports: new Map(), start: start.at };
  let k = i + 2;
  // #(parameter W = 8, …)
  if (toks[k]?.v === '#') {
    const end = closing(toks, k + 1);
    for (const [a, b] of split(toks, k + 2, end - 1)) param(a, b);
    k = end;
  }
  function param(a, b) {
    let s = a;
    while (s < b && (iword(toks[s], 'parameter') || iword(toks[s], 'localparam'))) s++;
    for (const [x, y] of split(toks, s, b)) {
      const eq = toks.slice(x, y).findIndex(t => t.v === '=');
      if (eq < 0) { errors.push(err(file, toks[x], `interface ${name}: its parameter has no default value`)); continue; }
      iface.params.set(toks[x + eq - 1].v, text(src, toks, x + eq + 1, y));
    }
  }
  // (input logic clk, …): its ports, inputs only
  if (toks[k]?.v === '(') {
    const end = closing(toks, k);
    let dir = null, type = '';
    for (const [a, b] of split(toks, k + 1, end - 1)) {
      let s = a;
      if (DIRS.has(toks[s].v)) { dir = toks[s].v; s++; }
      const d = declName(src, toks, s, b);
      if (!d) { errors.push(err(file, toks[a], `interface ${name}: a port it cannot read`)); continue; }
      if (d.nameAt > s) type = text(src, toks, s, d.nameAt);
      if (dir !== 'input') errors.push(err(file, toks[a], `interface ${name}: its port '${d.name}' is not an input (an interface's ports are its inputs)`));
      iface.ports.push(d.name);
      iface.signals.set(d.name, { type: type || 'logic', dims: d.dims, port: true });
    }
    k = end;
  }
  if (toks[k]?.v === ';') k++;
  // its items, each to its ';'
  while (k < toks.length && toks[k].t !== 'eof' && !iword(toks[k], 'endinterface')) {
    let e = k, depth = 0;
    for (; e < toks.length && toks[e].t !== 'eof'; e++) {
      const t = toks[e];
      if (t.t === 'op' && OPEN.has(t.v)) depth++;
      else if (t.t === 'op' && CLOSE.has(t.v)) depth--;
      else if (depth === 0 && t.v === ';') break;
      if (depth === 0 && iword(t, 'endinterface')) break;
    }
    const first = toks[k];
    if (iword(first, 'modport')) modport(k + 1, e);
    else if (iword(first, 'parameter') || iword(first, 'localparam')) param(k, e);
    else if (['logic', 'wire', 'reg', 'bit', 'integer', 'byte', 'int', 'shortint', 'longint', 'tri'].some(w => iword(first, w))) decl(k, e);
    else errors.push(err(file, first, `interface ${name}: '${first.v}' in an interface is not supported: an interface holds its signals, parameters and modports`));
    k = e + (toks[e]?.v === ';' ? 1 : 0);
  }
  function decl(a, b) {
    const parts = split(toks, a, b);
    let type = null;
    for (const [x, y] of parts) {
      if (toks.slice(x, y).some(t => t.v === '=')) { errors.push(err(file, toks[x], `interface ${name}: a signal with a value given in its declaration is not supported (assign it in a module)`)); continue; }
      const d = declName(src, toks, x, y);
      if (!d) { errors.push(err(file, toks[x], `interface ${name}: a declaration it cannot read`)); continue; }
      if (type == null) type = text(src, toks, x, d.nameAt);
      iface.signals.set(d.name, { type, dims: d.dims });
    }
  }
  function modport(a, b) {
    for (const [x, y] of split(toks, a, b)) {
      const mp = toks[x].v, list = [];
      if (toks[x + 1]?.v !== '(') { errors.push(err(file, toks[x], `interface ${name}: modport ${mp}: its list in ( )`)); continue; }
      let dir = null;
      for (const [p, q] of split(toks, x + 2, closing(toks, x + 1) - 1)) {
        let s = p;
        if (['import', 'export', 'clocking'].some(w => iword(toks[s], w))) { errors.push(err(file, toks[s], `interface ${name}: modport ${mp}: '${toks[s].v}' in a modport is not supported (its signals' directions are)`)); continue; }
        if (DIRS.has(toks[s].v)) { dir = toks[s].v; s++; }
        if (!dir || toks[s]?.t !== 'id' || s + 1 !== q) { errors.push(err(file, toks[p], `interface ${name}: modport ${mp}: a signal with its direction (input, output, inout)`)); continue; }
        list.push({ dir, name: toks[s].v, tok: toks[s] });
      }
      iface.modports.set(mp, list);
    }
  }
  const end = toks[k];
  if (!iword(end, 'endinterface')) { errors.push(err(file, start, `interface ${name}: no endinterface`)); return { iface, next: k }; }
  k++;
  if (toks[k]?.v === ':' && toks[k + 1]?.t === 'id') k += 2;   // (endinterface : bus_if)
  iface.end = tokEnd(src, toks[k - 1]);
  for (const [mp, list] of iface.modports) for (const s of list) if (!iface.signals.has(s.name)) errors.push(err(file, s.tok, `interface ${name}: modport ${mp}: '${s.name}' is not a signal of the interface`));
  return { iface, next: k };
}

// an interface's signal's type, its parameters as values (an instance's, else their defaults)
function typeOf(iface, sig, values = new Map()) {
  const all = new Map([...iface.params, ...values]);
  let t = iface.signals.get(sig).type;
  for (let round = 0; round < 8 && [...all.keys()].some(p => new RegExp(`\\b${p}\\b`).test(t)); round++) t = t.replace(/\b[A-Za-z_]\w*\b/g, w => (all.has(w) ? `(${all.get(w)})` : w));
  return t;
}
// the signals a port or a connection of an interface carries: [{ name, dir? }]
const carried = (iface, modport) => (modport ? iface.modports.get(modport) : [...iface.signals.keys()].map(name => ({ name })));

/** The sources with their interfaces flattened: { sources (each rewritten one a copy, the others as they are), errors,
 *  uses: path -> [{ what: 'interface' | 'modport', line }], names: the interfaces' }. Sources with no interface are returned as they are. */
export function flattenInterfaces(sources) {
  const verilog = sources.filter(s => s.lang === 'verilog' && /\binterface\b/.test(s.text));
  if (!verilog.length) return { sources, errors: [], uses: new Map() };
  const errors = [], uses = new Map(), ifaces = new Map(), files = new Map();
  for (const s of sources.filter(x => x.lang === 'verilog')) {
    const toks = tokenize(s.text, s.path, []).tokens;
    files.set(s, toks);
    for (let i = 0; i < toks.length; i++) {
      if (!iword(toks[i], 'interface') || iword(toks[i - 1], 'virtual') || toks[i + 1]?.t !== 'id') continue;
      const { iface, next } = readInterface(s.path, s.text, toks, i, errors);
      if (iface.start == null || iface.end == null) { errors.push(err(s.path, toks[i], `interface ${iface.name}: inside a macro: not supported`)); continue; }
      if (ifaces.has(iface.name)) errors.push(err(s.path, toks[i], `interface ${iface.name} is defined twice`));
      ifaces.set(iface.name, iface);
      use(s.path, 'interface', toks[i].line);
      i = next - 1;
    }
  }
  if (!ifaces.size) return { sources, errors, uses };
  function use(path, what, line) {
    const l = uses.get(path) || [];
    if (!l.some(x => x.what === what)) l.push({ what, line });
    uses.set(path, l);
  }
  // every module's interface ports: name -> { iface, modport }; their places in its port list
  const modulePorts = new Map(), positions = new Map(), mods = new Map();
  for (const [s, toks] of files) {
    mods.set(s, modules(toks));
    for (const m of mods.get(s)) {
      m.hp = headerPorts(s, toks, m);
      modulePorts.set(m.name, m.hp.ports);
      positions.set(m.name, m.hp.positions);
    }
  }
  return { sources: sources.map(s => (files.has(s) ? rewrite(s, files.get(s)) : s)), errors, uses, names: new Set(ifaces.keys()) };

  // the modules of a file: { name, i: 'module', header: [open, close) of its port list, end: 'endmodule' } (a program
  // block's too, to its 'endprogram', #8814)
  function modules(toks) {
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const prog = toks[i].t === 'id' && toks[i].v === 'program' && toks[i + 1]?.t === 'id';
      if (!prog && !(toks[i].t === 'kw' && (toks[i].v === 'module' || toks[i].v === 'macromodule'))) continue;
      const m = { name: toks[i + 1]?.v, i, header: null, end: toks.length };
      let k = i + 2;
      while (k < toks.length && toks[k].v !== '(' && toks[k].v !== ';') k = toks[k].v === '#' ? closing(toks, k + 1) : k + 1;
      if (toks[k]?.v === '(') { const e = closing(toks, k); m.header = [k + 1, e - 1]; k = e; }
      for (; k < toks.length; k++) if (prog ? toks[k].t === 'id' && toks[k].v === 'endprogram' : toks[k].t === 'kw' && toks[k].v === 'endmodule') break;
      m.end = k;
      out.push(m);
      i = k;
    }
    return out;
  }
  // a module's header's interface ports: { ports: Map name -> { iface, modport }, items: [[a, b, name]], positions: their
  // places in the port list }
  function headerPorts(s, toks, m) {
    const ports = new Map(), items = [], positions = new Set();
    if (!m.header) return { ports, items, positions };
    for (const [n, [a, b]] of split(toks, ...m.header).entries()) {
      const iface = ifaces.get(toks[a].v);
      if (!iface || toks[a].t !== 'id') continue;
      let k = a + 1, modport = null;
      if (toks[k]?.v === '.' && toks[k + 1]?.t === 'id') { modport = toks[k + 1].v; k += 2; }
      if (toks[k]?.t !== 'id' || k + 1 !== b) { errors.push(err(s.path, toks[a], `module ${m.name}: its port of interface ${iface.name}: <interface>[.<modport>] <name>`)); continue; }
      if (modport && !iface.modports.has(modport)) { errors.push(err(s.path, toks[a + 2], `'${modport}' is not a modport of interface ${iface.name}`)); continue; }
      if (modport) use(s.path, 'modport', toks[a].line);
      ports.set(toks[k].v, { iface, modport });
      items.push([a, b, toks[k].v]);
      positions.add(n);
    }
    return { ports, items, positions };
  }

  function rewrite(s, toks) {
    const src = s.text, edits = [];
    const edit = (a, b, t) => edits.push([a, b, t]);
    // an interface's definition: blanked, its lines kept
    for (const f of ifaces.values()) if (f.file === s.path) edit(f.start, f.end, src.slice(f.start, f.end).replace(/[^\n]/g, ' '));
    for (const m of mods.get(s)) module(m);
    virtuals();
    if (!edits.length) return s;
    edits.sort((x, y) => y[0] - x[0]);
    let out = src;
    for (const [a, b, t] of edits) out = out.slice(0, a) + t + out.slice(b);
    return { ...s, text: out };

    // virtual [interface] bus_if[.mp] [#(…)]: the interface's signals in the type (#8836)
    function virtuals() {
      for (let i = 0; i < toks.length; i++) {
        if (!iword(toks[i], 'virtual')) continue;
        let k = i + 1;
        if (iword(toks[k], 'interface')) k++;
        const iface = ifaces.get(toks[k]?.v);
        if (!iface || toks[k].t !== 'id') continue;
        let modport = null;
        if (toks[k + 1]?.v === '.' && toks[k + 2]?.t === 'id') {
          modport = toks[k + 2].v;
          // (an unknown one: said, the interface's signals in its place)
          if (!iface.modports.has(modport)) { errors.push(err(s.path, toks[k + 2], `'${modport}' is not a modport of interface ${iface.name}`)); modport = null; }
          k += 2;
        }
        const values = toks[k + 1]?.v === '#' ? paramValues(iface, k + 1) : new Map();
        const end = toks[k + 1]?.v === '#' ? closing(toks, k + 2) - 1 : k;
        const sigs = carried(iface, modport).map(x => `${x.dir ?? ''} ${typeOf(iface, x.name, values)} ${x.name}${iface.signals.get(x.name).dims}`.trim());
        edit(toks[i].at, tokEnd(src, toks[end]), `virtual interface ${iface.name}${modport ? `.${modport}` : ''} (${sigs.join(', ').replace(/\s*\n\s*/g, ' ')})`);
        i = end;
      }
    }
    // #(…)'s values of an interface's parameters, toks[k] the '#'
    function paramValues(iface, k) {
      const values = new Map(), names = [...iface.params.keys()];
      split(toks, k + 2, closing(toks, k + 1) - 1).forEach(([a, b], n) => {
        if (toks[a].v === '.' && toks[a + 1]?.t === 'id') values.set(toks[a + 1].v, text(src, toks, a + 3, b - 1));
        else if (names[n]) values.set(names[n], text(src, toks, a, b));
      });
      return values;
    }

    function module(m) {
      const { items } = m.hp;
      const locals = new Map();   // name -> { iface, modport, values }
      for (const [, , name] of items) locals.set(name, { ...modulePorts.get(m.name).get(name), values: new Map() });
      const body = [m.header ? m.header[1] + 1 : m.i + 2, m.end];
      // a port with no modport: the signals the module assigns are its outputs
      const written = new Set();
      for (let i = body[0]; i < body[1]; i++) {
        const t = toks[i];
        if (!locals.has(t.v) || toks[i + 1]?.v !== '.' || toks[i + 2]?.t !== 'id' || toks[i - 1]?.v === '.') continue;
        let k = i + 3;
        while (toks[k]?.v === '[') k = closing(toks, k);
        const lhs = ITEM_START.has(toks[i - 1]?.v) || LHS_AFTER.has(toks[i - 1]?.v);
        if (lhs && (toks[k]?.v === '=' || toks[k]?.v === '<=')) written.add(`${t.v}.${toks[i + 2].v}`);
      }
      for (const [a, b, name] of items) {
        const { iface, modport } = locals.get(name);
        edit(toks[a].at, tokEnd(src, toks[b - 1]), carried(iface, modport).map(x => {
          const dir = x.dir || (written.has(`${name}.${x.name}`) && !iface.signals.get(x.name).port ? 'output' : 'input');
          return `${dir} ${typeOf(iface, x.name)} ${esc(name, x.name)}${iface.signals.get(x.name).dims}`;
        }).join(', '));
      }
      for (let i = body[0]; i < body[1]; i++) {
        const t = toks[i];
        // an interface's instance: bus_if [#(…)] bus [(…)] [, bus2 [(…)]];
        if (t.t === 'id' && ifaces.has(t.v) && (ITEM_START.has(toks[i - 1]?.v) || i === body[0]) && (toks[i + 1]?.t === 'id' || toks[i + 1]?.v === '#')) {
          i = instance(t, i) - 1;
          continue;
        }
        // a module's instance whose ports are interfaces': its connections to them
        if (t.t === 'id' && modulePorts.get(t.v)?.size && (ITEM_START.has(toks[i - 1]?.v) || i === body[0])) {
          i = connections(t.v, i) - 1;
          continue;
        }
        if (locals.has(t.v) && toks[i - 1]?.v !== '.') i = reference(i) - 1;
      }

      function instance(t, i) {
        const iface = ifaces.get(t.v);
        let k = i + 1;
        const values = toks[k]?.v === '#' ? paramValues(iface, k) : new Map();
        if (toks[k]?.v === '#') k = closing(toks, k + 1);
        const decls = [];
        let semi = k;
        for (; semi < toks.length && toks[semi].v !== ';'; semi = toks[semi].v === '(' ? closing(toks, semi) : semi + 1);
        for (const [a, b] of split(toks, k, semi)) {
          const name = toks[a].v;
          if (toks[a + 1]?.v === '[') { errors.push(err(s.path, toks[a], `interface ${iface.name}: an array of interfaces (${name}[…]) is not supported`)); continue; }
          locals.set(name, { iface, modport: null, values });
          for (const sig of iface.signals.keys()) decls.push(`${typeOf(iface, sig, values)} ${esc(name, sig)}${iface.signals.get(sig).dims};`);
          // its ports: (clk) or (.clk(clk)), assigned
          if (toks[a + 1]?.v === '(') {
            split(toks, a + 2, closing(toks, a + 1) - 1).forEach(([x, y], n) => {
              const named = toks[x].v === '.';
              const port = named ? toks[x + 1].v : iface.ports[n];
              const expr = named ? (toks[x + 2]?.v === '(' ? text(src, toks, x + 3, y - 1) : port) : text(src, toks, x, y);
              if (!iface.ports.includes(port)) { errors.push(err(s.path, toks[x], `interface ${iface.name}: no port ${named ? `'${port}'` : n + 1}`)); return; }
              if (expr) decls.push(`assign ${esc(name, port)} = ${expr};`);
            });
          }
        }
        edit(t.at, tokEnd(src, toks[semi]), decls.join(' '));
        return semi + 1;
      }

      // M [#(…)] u (.p(bus), .q(bus.slave), .r, …): each connection to an interface port, one per signal it carries
      function connections(mod, i) {
        const ports = modulePorts.get(mod);
        let k = i + 1;
        if (toks[k]?.v === '#') k = closing(toks, k + 1);
        let semi = k;
        for (; semi < toks.length && toks[semi].v !== ';'; semi = toks[semi].v === '(' ? closing(toks, semi) : semi + 1);
        for (let u = k; u < semi; u++) {
          if (toks[u].v !== '(' || toks[u - 1]?.t !== 'id') continue;
          const end = closing(toks, u);
          split(toks, u + 1, end - 1).forEach(([a, b], n) => {
            if (toks[a].v !== '.') {
              if (positions.get(mod).has(n)) errors.push(err(s.path, toks[a], `module ${mod}: an interface port connected by its position: connect it by name (.<port>(<interface>))`));
              else refs(a, b);
              return;
            }
            const port = toks[a + 1]?.v, p = ports.get(port);
            if (!p) { refs(a + 2, b); return; }
            // (.p implicit: the local interface p)
            const x = toks[a + 2]?.v === '(' ? a + 3 : null;
            const local = locals.get(x == null ? port : toks[x]?.v);
            const whole = x == null ? true : (x + 1 === b - 1 || (toks[x + 1]?.v === '.' && x + 3 === b - 1 && local?.iface.modports.has(toks[x + 2]?.v)));
            if (!local || !whole) { errors.push(err(s.path, toks[a], `module ${mod}: its port '${port}' (interface ${p.iface.name}) connected to ${x == null ? `'${port}'` : `'${text(src, toks, x, b - 1)}'`}: connect it to an interface of ${p.iface.name}`)); return; }
            if (local.iface !== p.iface) { errors.push(err(s.path, toks[a], `module ${mod}: its port '${port}' is interface ${p.iface.name}'s, '${x == null ? port : toks[x].v}' interface ${local.iface.name}'s`)); return; }
            const name = x == null ? port : toks[x].v;
            edit(toks[a].at, tokEnd(src, toks[b - 1]), carried(p.iface, p.modport).map(sg => `.${esc(port, sg.name)}(${esc(name, sg.name)})`).join(', '));
          });
          u = end - 1;
        }
        return semi + 1;
      }
      // the references in toks[a..b)
      function refs(a, b) { for (let r = a; r < b; r++) if (locals.has(toks[r].v) && toks[r - 1]?.v !== '.') r = reference(r) - 1; }
      // bus.data → \bus.data ; returns the index after it
      function reference(i) {
        const l = locals.get(toks[i].v);
        // (the instance, or a modport of it, as a value: a virtual interface's, #8836)
        const mp = toks[i + 1]?.v === '.' && toks[i + 2]?.t === 'id' && l.iface.modports.has(toks[i + 2].v) && !l.iface.signals.has(toks[i + 2].v) ? toks[i + 2].v : null;
        if (mp || toks[i + 1]?.v !== '.' || toks[i + 2]?.t !== 'id') {
          const last = mp ? i + 2 : i, a = toks[i].at, b = tokEnd(src, toks[last]);
          if (a == null || b == null) { errors.push(err(s.path, toks[i], `interface ${l.iface.name}: its instance used inside a macro: not supported`)); return last + 1; }
          const sigs = carried(l.iface, l.modport).filter(x => !mp || l.iface.modports.get(mp).some(y => y.name === x.name));
          edit(a, b, `$__interface("${l.iface.name}${mp ? `.${mp}` : ''}", ${sigs.map(x => esc(toks[i].v, x.name)).join(', ')})`);
          return last + 1;
        }
        const sig = toks[i + 2].v;
        const allowed = carried(l.iface, l.modport).map(x => x.name);
        if (!allowed.includes(sig)) {
          errors.push(err(s.path, toks[i + 2], `'${sig}' is not a signal of interface ${l.iface.name}${l.modport ? `'s modport ${l.modport}` : ''}`));
          return i + 3;
        }
        const a = toks[i].at, b = tokEnd(src, toks[i + 2]);
        if (a == null || b == null) { errors.push(err(s.path, toks[i], `interface ${l.iface.name}: its signal used inside a macro: not supported`)); return i + 3; }
        edit(a, b, esc(toks[i].v, sig));
        return i + 3;
      }
    }
  }
}
