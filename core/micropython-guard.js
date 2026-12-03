// Silinx - an ESP32 node's MicroPython kept from the JavaScript it runs in (#6323, after #6245): MicroPython's
// WebAssembly port (its npm build and Silinx's JSPI one, the same JavaScript) hands its program a JavaScript value through
// one table, the global proxy_js_ref (a JsProxy is its index; its `js` module the table's first entry, globalThis), and
// finds a value's index again in proxy_js_ref_map. Both are guarded here before MicroPython loads: the table keeps only
// the values of a node's bridge (jsBridge: the module _silinx, its functions) and puts an empty frozen function (DENIED) in
// place of any other (globalThis, a function's constructor, a JavaScript error, what jsffi.to_js made, …); the map finds only the
// bridge's, so an object left out takes a new entry (DENIED) each time, never another one's. The bridge itself
// cannot be changed from the program (a property set or deleted, its prototype: ignored) and returns no objects (its
// arrays as hex strings, core/esp32-engine.js), so the program reaches nothing but the node: in Node, in the page's
// Worker and on the page's thread (JSPI).
//
//   guardJsFfi();                                         // once per realm, before loadMicroPython (again: nothing)
//   const before = guardedTables(); const mp = await loadMicroPython(…); assertGuarded(mp, before);   // else throws
//   mp.registerJsModule('_silinx', jsBridge({ line: () => …, … }));
//
// Isomorphic ES module, no DOM, no imports.

const KEY = Symbol.for('silinx.micropython-guard');
// (the realm's guard, shared by every copy of this module loaded in it)
const shared = () => globalThis[KEY] ?? Object.defineProperty(globalThis, KEY, { value: { allowed: new WeakSet(), denied: Object.freeze(denied), tables: 0 } })[KEY];
// (called or made by the program, it ends its run saying why)
function denied() { throw new Error(DENIED_TEXT); }

/** What a program that calls a JavaScript value not its bridge's is told (its run ends). */
export const DENIED_TEXT = 'a MicroPython node\'s program reaches no JavaScript but its node\'s (machine, microbit, time): js and jsffi give it nothing to call';

/** The empty frozen function the program gets in place of any JavaScript value but its bridge's: it has no property of
 *  its own but its name, length and prototype, and what it inherits or holds is denied in turn. */
export const DENIED = shared().denied;

// (the table: a value not the bridge's replaced as it is stored, and in the table it replaces)
const guardTable = (allowed, a) => {
  const keep = v => v === undefined || allowed.has(v) ? v : DENIED;
  return new Proxy(Array.from(a, keep), { set: (t, k, v) => { t[k] = typeof k === 'string' && /^\d+$/.test(k) ? keep(v) : v; return true; } });
};

// (the map: only the bridge's values found again; the others never kept, so a freed entry is never another's)
const guardMap = (allowed, m) => {
  const g = new Map();
  const get = g.get.bind(g), set = g.set.bind(g);
  g.get = k => allowed.has(k) ? get(k) : undefined;
  g.set = (k, v) => { if (allowed.has(k)) set(k, v); return g; };
  for (const [k, v] of m ?? []) g.set(k, v);
  return g;
};

/** The realm's MicroPython guarded: proxy_js_ref and proxy_js_ref_map made accessors that guard every table and map
 *  MicroPython puts there (each load's proxy_js_init), and the ones already there. Once per realm. */
export function guardJsFfi(g = globalThis) {
  const s = shared();
  if (Object.getOwnPropertyDescriptor(g, 'proxy_js_ref')?.get?.[KEY]) return;
  for (const [name, wrap] of [['proxy_js_ref', a => guardTable(s.allowed, a ?? [])], ['proxy_js_ref_map', m => guardMap(s.allowed, m)]]) {
    let value = g[name] === undefined ? undefined : wrap(g[name]);
    const get = () => value;
    get[KEY] = true;
    Object.defineProperty(g, name, { get, set: v => { value = wrap(v); if (name === 'proxy_js_ref') s.tables++; }, configurable: false, enumerable: false });
  }
}

/** How many tables MicroPython has put through the guard in this realm (one per load): before a load, for guarded(). */
export const guardedTables = () => shared().tables;

/** What the engine says when a MicroPython loaded is not guarded (its program not run). */
export const UNGUARDED_TEXT = 'MicroPython\'s JavaScript bridge is not guarded in this build (its proxy_js_ref was not put through Silinx\'s guard): the ESP32 node\'s program is not run';

/** The guard checked on a MicroPython just loaded (`mp`; `before`: guardedTables() before its load), failing closed (#6323:
 *  a build whose JavaScript keeps its table elsewhere, or by another name, would not be guarded): its load put its table
 *  through the guard, the table's first entry (globalThis) is DENIED, and its program's `js` reaches nothing; else
 *  throws UNGUARDED_TEXT. */
export function assertGuarded(mp, before, g = globalThis) {
  const s = shared();
  let reached = true;
  if (s.tables > before && g.proxy_js_ref?.[0] === DENIED) {
    try { mp.runPython("__import__('js').Object"); } catch { reached = false; }
  }
  if (reached) throw new Error(UNGUARDED_TEXT);
}

// (a value of the bridge: the program can call it and read it, never change it)
const fixed = (allowed, v) => {
  const p = new Proxy(v, { set: () => true, defineProperty: () => true, deleteProperty: () => true, setPrototypeOf: () => true });
  allowed.add(p);
  return p;
};

/** A node's bridge as the program may hold it: an object with no prototype of `fns`' functions, each and the object
 *  unchangeable from the program, the only JavaScript values the guarded table keeps. */
export function jsBridge(fns) {
  const { allowed } = shared(), o = Object.create(null);
  for (const [k, f] of Object.entries(fns)) if (typeof f === 'function') o[k] = fixed(allowed, f);
  return fixed(allowed, o);
}
