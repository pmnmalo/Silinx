import { VIEW_RE as DRAWING_RE } from './drawing-kinds.js';
// The drawings' diffs and merges (#3197, phase 3 of #3194): a schematic (.sch.json), an ASM chart (.asm.json), a state
// diagram (.fsm.json), a truth table (.tt.json), a Boolean function (.bool.json), a Petri net (.pn.json) or a circuit
// (.circ.json, #4203) compared, and merged, object by object, never as text. A drawing is a description (its name, clock, reset… : its properties) and
// collections of objects (its arrays of objects: symbols, wires, labels, ports; nodes, edges; states, transitions;
// places, arcs; inputs, outputs, registers…), each object known by its id (or, with none, its name), and maps (a
// Boolean function's table and expressions: an output's column each), each entry known by its name. A diff says what
// was added, removed, moved (only its place changed) or changed; a three-way merge (the base: the last commit both
// sides had) takes what only one side changed and leaves what both changed differently to the user, "mine" or "theirs"
// for each, never mixed. Isomorphic.

/** The drawings' files: their kind by the name (a register map's too, #10555: merged by core/regmap-merge.js). */
export { DRAWING_RE };
export const drawingKind = path => DRAWING_RE.exec(String(path || ''))?.[1].toLowerCase() || null;

// an object's place, not what it is: a change of these only is a move
const GEOMETRY = new Set(['x', 'y', 'points', 'bend', 'rot', 'mirror', 'w', 'h', 'width2', 'labelX', 'labelY', 'labelDx', 'labelDy', 'cx', 'cy', 'route']);

const keyOf = o => (o && typeof o === 'object' && !Array.isArray(o) ? (o.id ?? o.name ?? null) : null);
// a collection: an array of objects each with its key, the keys distinct
const isCollection = v => Array.isArray(v) && v.length > 0 && v.every(o => keyOf(o) !== null) && new Set(v.map(keyOf)).size === v.length;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byKey = arr => new Map((arr || []).map(o => [String(keyOf(o)), o]));
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
// the maps of a set of versions: a property that is a map in every version that has it (its entries merged one by one)
const MAPS = new Set(['table', 'exprs', 'outputsByState']);
function maps(...docs) {
  const names = new Set();
  for (const d of docs) for (const [k, v] of Object.entries(d || {})) if (MAPS.has(k) && isMap(v)) names.add(k);
  return [...names].filter(k => docs.every(d => !d || !(k in d) || isMap(d[k])));
}
const entries = m => new Map(Object.entries(m || {}));

// the collections of a set of versions (an array that is one in any version, or empty in all where it is one)
function collections(...docs) {
  const names = new Set();
  for (const d of docs) for (const [k, v] of Object.entries(d || {})) if (isCollection(v)) names.add(k);
  for (const k of [...names]) if (docs.some(d => d && k in d && !(Array.isArray(d[k]) && (d[k].length === 0 || isCollection(d[k]))))) names.delete(k);
  return [...names];
}

/** What changed from a to b: { added, removed, moved, changed: [{ coll, key, fields? }], props: [name] }. */
export function diffDrawings(a, b) {
  const out = { added: [], removed: [], moved: [], changed: [], props: [] };
  const colls = collections(a, b);
  for (const coll of colls) {
    const A = byKey(a?.[coll]), B = byKey(b?.[coll]);
    for (const [key, o] of B) {
      const p = A.get(key);
      if (!p) { out.added.push({ coll, key }); continue; }
      if (same(p, o)) continue;
      const fields = [...new Set([...Object.keys(p), ...Object.keys(o)])].filter(f => !same(p[f], o[f])).sort();
      (fields.every(f => GEOMETRY.has(f)) ? out.moved : out.changed).push({ coll, key, fields });
    }
    for (const key of A.keys()) if (!B.has(key)) out.removed.push({ coll, key });
  }
  const mapNames = maps(a, b);
  for (const coll of mapNames) {
    const A = entries(a?.[coll]), B = entries(b?.[coll]);
    for (const [key, v] of B) { if (!A.has(key)) out.added.push({ coll, key }); else if (!same(A.get(key), v)) out.changed.push({ coll, key, fields: [] }); }
    for (const key of A.keys()) if (!B.has(key)) out.removed.push({ coll, key });
  }
  for (const k of [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])]) if (!colls.includes(k) && !mapNames.includes(k) && !same(a?.[k], b?.[k])) out.props.push(k);
  out.props.sort();
  return out;
}

/** Whether a diff has nothing. */
export const noDiff = d => !d.added.length && !d.removed.length && !d.moved.length && !d.changed.length && !d.props.length;

/** A conflict's id: 'coll/key' for an object, '.name' for a property. */
export const conflictId = c => (c.coll ? `${c.coll}/${c.key}` : `.${c.prop}`);

// the fields of an object that name another one by its id (a transition's states, an edge's nodes, an arc's place and
// transition), and the drawing's own (its initial state)
const REF_FIELDS = ['from', 'to', 'source', 'target', 'place', 'transition'];
const SEQ = /^(.*?)(\d+)$/;
// the next free name of a sequence (its prefix, a number after every one `taken` has)
function nextFree(prefix, taken) {
  let n = 0;
  for (const t of taken) { const m = SEQ.exec(t); if (m && m[1] === prefix) n = Math.max(n, +m[2]); }
  return `${prefix}${n + 1}`;
}

/** Theirs' objects that both sides added under one id, differently, given new ids (#4202): a drawing's ids are
 *  sequential (S7, s4, W80: the next free number), so two copies that each added an object gave it the same. Theirs'
 *  is renamed to the next free id of its sequence, theirs' references to it with it, and an automatic name (S3, inst_4)
 *  that mine's object has too, the next free one: both objects kept, no conflict. An id that is no sequence's, an
 *  object known by its name (a port, an output: one name, one thing) or a drawing with no base (added on both sides)
 *  are left as they are. Returns { theirs (a copy, or the same when nothing is renamed), renamed: [{ coll, from, to }] }. */
export function rekeyTheirs(base, mine, theirs) {
  const renamed = [];
  if (!base || !Object.keys(base).length || !theirs) return { theirs, renamed };
  const colls = collections(base, mine, theirs);
  const ids = new Set();
  for (const d of [base, mine, theirs]) for (const c of colls) for (const o of d?.[c] || []) if (o.id !== undefined) ids.add(String(o.id));
  const taken = Object.fromEntries(colls.map(c => [c, new Set([...(base[c] || []), ...(mine?.[c] || []), ...(theirs[c] || [])].map(o => o.name).filter(n => typeof n === 'string'))]));
  // (rounds: an object both added alike, its reference to one renamed, is theirs' own once that reference follows)
  let out = theirs;
  for (;;) {
    const map = new Map(), objs = new Map();   // (old id -> new id; 'coll/old id' -> { id, name })
    for (const c of colls) {
      const B = byKey(base[c]), M = byKey(mine?.[c]);
      for (const o of out[c] || []) {
        if (o.id === undefined) continue;
        const id = String(o.id), m = M.get(id), p = SEQ.exec(id);
        if (!p || B.has(id) || !m || same(m, o)) continue;
        const to = nextFree(p[1], ids);
        ids.add(to); map.set(id, to); renamed.push({ coll: c, from: id, to });
        let name = o.name;
        if (typeof name === 'string' && name === m.name && SEQ.test(name)) { name = nextFree(SEQ.exec(name)[1], taken[c]); taken[c].add(name); }
        objs.set(`${c}/${id}`, { id: to, name });
      }
    }
    if (!map.size) return { theirs: out, renamed };
    out = structuredClone(out);
    for (const c of colls) {
      for (const o of out[c] || []) {
        if (o.id === undefined) continue;
        const n = objs.get(`${c}/${o.id}`);
        if (n) { o.id = n.id; if (n.name !== undefined) o.name = n.name; }
        for (const f of REF_FIELDS) if (typeof o[f] === 'string' && map.has(o[f])) o[f] = map.get(o[f]);
      }
    }
    if (typeof out.initial === 'string' && map.has(out.initial)) out.initial = map.get(out.initial);
  }
}

/** A three-way merge: { merged, conflicts: [{ coll, key, base, mine, theirs } | { prop, base, mine, theirs }], renamed:
 *  theirs' objects given new ids (rekeyTheirs) }; with choices ({ [conflictId]: 'mine' | 'theirs' }) each conflict
 *  takes its side's (an object removed on that side: removed). A conflict with no choice keeps mine in `merged`. */
export function mergeDrawings(base, mine, theirsIn, choices = {}) {
  const { theirs, renamed } = rekeyTheirs(base, mine, theirsIn);
  const conflicts = [];
  const pick = (id, b, m, t) => {
    if (same(m, t)) return m;
    if (same(m, b)) return t;
    if (same(t, b)) return m;
    return choices[id] === 'theirs' ? t : m;
  };
  const merged = {};
  const colls = collections(base, mine, theirs), mapNames = maps(base, mine, theirs);
  // the properties, in mine's order, then theirs' new ones
  const props = [...new Set([...Object.keys(mine || {}), ...Object.keys(theirs || {}), ...Object.keys(base || {})])];
  for (const k of props) {
    if (colls.includes(k) || mapNames.includes(k)) { merged[k] = null; continue; }
    const b = base?.[k], m = mine?.[k], t = theirs?.[k];
    if (!same(m, t) && !same(m, b) && !same(t, b)) conflicts.push({ prop: k, base: b, mine: m, theirs: t });
    const v = pick(`.${k}`, b, m, t);
    if (v === undefined) delete merged[k]; else merged[k] = v;
  }
  for (const coll of colls) {
    const B = byKey(base?.[coll]), M = byKey(mine?.[coll]), T = byKey(theirs?.[coll]);
    const keys = [...new Set([...M.keys(), ...T.keys()])];
    const out = [];
    for (const key of keys) {
      const b = B.get(key), m = M.get(key), t = T.get(key);
      if (!same(m, t) && !same(m, b) && !same(t, b)) conflicts.push({ coll, key, base: b ?? null, mine: m ?? null, theirs: t ?? null });
      const v = pick(`${coll}/${key}`, b, m, t);
      if (v !== undefined) out.push(v);
    }
    merged[coll] = out;
  }
  for (const coll of mapNames) {
    const B = entries(base?.[coll]), M = entries(mine?.[coll]), T = entries(theirs?.[coll]);
    const out = {};
    for (const key of new Set([...M.keys(), ...T.keys()])) {
      const b = B.get(key), m = M.get(key), t = T.get(key);
      if (!same(m, t) && !same(m, b) && !same(t, b)) conflicts.push({ coll, key, base: b ?? null, mine: m ?? null, theirs: t ?? null });
      const v = pick(`${coll}/${key}`, b, m, t);
      if (v !== undefined) out[key] = v;
    }
    // (a map one side added, the other has not: as it is)
    merged[coll] = (mine && coll in mine) || (theirs && coll in theirs) ? out : undefined;
  }
  for (const k of Object.keys(merged)) if (merged[k] === null || merged[k] === undefined) delete merged[k];
  return { merged, conflicts, renamed };
}

/** The conflicts' resolution, every one chosen: the merged drawing, or an Error naming the conflicts left. */
export function resolveDrawing(base, mine, theirs, choices = {}) {
  const { merged, conflicts } = mergeDrawings(base, mine, theirs, choices);
  requireChosen(conflicts, choices);
  return merged;
}

/** An Error naming the conflicts with no choice, when there is one. */
export function requireChosen(conflicts, choices) {
  const left = conflicts.map(conflictId).filter(id => choices[id] !== 'mine' && choices[id] !== 'theirs');
  if (left.length) throw Object.assign(new Error(`not every conflict is resolved: ${left.join(', ')}`), { status: 400, left });
}

/** The objects a merge leaves pointing at nothing (an edge, a transition, an arc, a wire's pin…): [{ coll, key, field,
 *  to }], so that a resolution that mixes the sides is said before it is saved, as Check Drawing would. */
export function danglingRefs(doc) {
  const ids = new Set();
  for (const v of Object.values(doc || {})) if (isCollection(v)) for (const o of v) if (o.id !== undefined) ids.add(String(o.id));
  const out = [];
  for (const [coll, v] of Object.entries(doc || {})) {
    if (!isCollection(v)) continue;
    for (const o of v) for (const f of ['from', 'to', 'source', 'target', 'place', 'transition']) {
      if (typeof o[f] === 'string' && /^[a-z]+\d+$/i.test(o[f]) && !ids.has(o[f])) out.push({ coll, key: String(keyOf(o)), field: f, to: o[f] });
    }
  }
  if (typeof doc?.initial === 'string' && /^[a-z]+\d+$/i.test(doc.initial) && !ids.has(doc.initial)) out.push({ coll: null, key: 'initial', field: 'initial', to: doc.initial });
  return out;
}
