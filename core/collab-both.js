// Two participants' changes of one value of a drawing at the same moment, both kept (#9379). In a shared project's
// document (core/collab-model.js) a value is a key of a Y.Map, and Yjs keeps one of two set at once: enough for a
// field, but a drawing's settings hold lists too (a bench's cables, a state diagram's inputs and outputs), and two new
// parts, or wires, of a circuit take the same next id: one participant's went, unsaid. The owner, who receives every
// change, sees the two items of one key made without knowing of each other, and puts back what the one that Yjs left
// out had: a list's own objects added, changed and deleted, into the other; a part or a wire under the next free id, its
// author's cables with it. That is a change of the owner's, given to all as any. (A truth table's inputs, whose order
// makes its rows, stay one value.)
//   keepBoth(doc) -> { take(bytes, apply): an editor's change applied by `apply()`, off() }
import * as Y from 'yjs';
import { drawingKind } from './drawing-kinds.js';

const VALUES_MAX = 2000;   // (the lists' values remembered, the base of a merge)
const COLLS = ['parts', 'wires'];
const key = id => `${id.client}:${id.clock}`;
const text = v => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x));
const same = (a, b) => text(a) === text(b);
const nameOf = x => (x && typeof x === 'object' ? x.id ?? x.name ?? null : x);
const low = s => String(s).toLowerCase();

/** The next free id of `id`'s sequence (U4 of U3), `taken` in lower case. */
export function nextId(id, taken) {
  const [, stem, n] = /^(.*?)(\d*)$/.exec(String(id));
  for (let i = Number(n || 1) + 1; ; i++) if (!taken.has(low(`${stem}${i}`))) return `${stem}${i}`;
}

/** A list with the changes of `mine` from `base` (null: not known, what both have) put into `theirs`, by the objects'
 *  ids or names: added, changed (a field both changed: theirs), deleted (one theirs changed: kept). An object that both
 *  added under one id takes the next free one (`taken`); under one name, it is one. */
export function mergeList(base, mine, theirs, taken = new Set()) {
  const by = l => new Map(l.map(x => [nameOf(x), x]));
  const M = by(mine), T = by(theirs), B = base ? by(base) : new Map([...M].filter(([n]) => T.has(n)));
  const used = new Set([...taken, ...M.keys(), ...T.keys()].map(low));
  const out = [];
  for (const x of theirs) {
    const n = nameOf(x), b = B.get(n), m = M.get(n);
    if (base && b !== undefined && m === undefined && same(x, b)) continue;
    if (b === undefined || m === undefined || !base || typeof x !== 'object') { out.push(x); continue; }
    const y = { ...x };
    for (const k of new Set([...Object.keys(b), ...Object.keys(m)])) if (!same(m[k], b[k]) && same(x[k], b[k])) { if (m[k] === undefined) delete y[k]; else y[k] = m[k]; }
    out.push(y);
  }
  for (const x of mine) {
    const n = nameOf(x);
    if (B.has(n)) continue;
    if (!T.has(n)) { out.push(x); continue; }
    if (x?.id === undefined || same(x, T.get(n))) continue;
    const id = nextId(x.id, used);
    used.add(low(id));
    out.push({ ...x, id });
  }
  return out;
}

export function keepBoth(doc) {
  const drawings = doc.getMap('drawings');
  const values = new Map();     // an item's id -> the list it set
  const due = [];
  let made = null;              // (what the change being taken deletes of its own: left so)
  const remember = item => {
    const v = item.content.getContent?.()[0];
    if (!Array.isArray(v)) return;
    values.set(key(item.id), v);
    if (values.size > VALUES_MAX) values.delete(values.keys().next().value);
  };
  // the drawing a map of the document is a part of: its settings, or a circuit's parts or wires
  const partOf = type => {
    const name = type._item?.parentSub, ymap = type._item?.parent;
    if (!(type instanceof Y.Map) || !(ymap instanceof Y.Map) || ymap._item?.parent !== drawings) return null;
    const kind = drawingKind(ymap._item.parentSub);
    if (name === 'settings') return kind && kind !== 'tt' ? { ymap, name } : null;
    return kind === 'circ' && COLLS.includes(name) ? { ymap, name } : null;
  };
  // an object's fields, as they were when its item was taken out
  const fieldsOf = item => Object.fromEntries([...item.content.type._map].filter(([, i]) => i.content instanceof Y.ContentAny && !(made && Y.isDeleted(made, i.id))).map(([k, i]) => [k, i.content.getContent()[0]]));

  const onTransaction = tr => {
    for (const [type, keys] of tr.changed) {
      const part = partOf(type);
      if (!part) continue;
      for (const k of keys) {
        const last = k === null ? null : type._map.get(k);
        if (!last) continue;
        const chain = [], fresh = [];
        for (let i = last; i; i = i.left) { chain.push(i); if (i.id.clock >= (tr.beforeState.get(i.id.client) ?? 0)) fresh.push(i); }
        if (part.name === 'settings') for (const i of fresh) remember(i);
        if (!made || last.deleted) continue;
        const at = id => id && chain.find(i => i.id.client === id.client && i.id.clock <= id.clock && id.clock < i.id.clock + i.length);
        const line = i => { const l = [i]; while ((i = at(i.origin)) && !l.includes(i)) l.push(i); return l; };
        const before = chain.find(i => !fresh.includes(i) && (!i.deleted || Y.isDeleted(tr.deleteSet, i.id)));
        const heads = [...fresh.filter(i => !Y.isDeleted(made, i.id)), ...(before ? [before] : [])];
        const lost = heads.filter(i => i !== last && !heads.some(j => j !== i && line(j).includes(i)));
        for (const i of lost) {
          const both = line(last), root = line(i).find(x => both.includes(x));
          if (part.name === 'settings') {
            const mine = i.content.getContent?.()[0];
            if (Array.isArray(mine)) due.push({ type, k, mine, base: root ? values.get(key(root.id)) ?? null : [] });
          } else if (i.content instanceof Y.ContentType && last.content instanceof Y.ContentType) {
            due.push({ type, k, ymap: part.ymap, fields: fieldsOf(i), client: i.id.client, old: i === before, other: last.id.client });
          }
        }
        // (whose cables are whose: a list's new ones, by their author)
        if (k === 'cables') for (const i of heads) {
          const root = at(i.origin), had = new Set((values.get(root ? key(root.id) : '') ?? []).map(nameOf));
          cables.push({ ymap: part.ymap, client: i.id.client, fresh: i !== before, had, value: i.content.getContent?.()[0] });
        }
      }
    }
  };
  let cables = [];
  const takenIn = ymap => {
    const s = ymap.get('settings')?.get('cables');
    return new Set([...COLLS.flatMap(c => [...(ymap.get(c)?.keys() ?? [])]), ...(Array.isArray(s) ? s.map(c => c.id) : [])].map(low));
  };
  // a part's new id in its author's cables: those of this change, or, of one here before, all but the other's
  const follow = (d, id) => {
    const own = c => cables.some(x => x.ymap === d.ymap && x.fresh && x.client === (d.old ? d.other : d.client) && Array.isArray(x.value) && !x.had.has(c.id) && x.value.some(y => same(y, c)));
    const end = e => (String(e).startsWith(`${d.k}.`) ? id + String(e).slice(d.k.length) : e);
    const moved = l => l.map(c => (own(c) !== d.old ? { ...c, a: end(c.a), b: end(c.b) } : c));
    const settings = d.ymap.get('settings'), now = settings?.get('cables');
    if (Array.isArray(now) && !same(moved(now), now)) settings.set('cables', moved(now));
    for (const x of due) if (x.k === 'cables' && x.type === settings) x.mine = moved(x.mine);
  };
  const onDone = () => {
    if (!due.length) { cables = []; return; }
    doc.transact(() => {
      for (const d of due) {
        if (!d.ymap || same({ ...d.fields, _o: 0 }, { ...d.type.get(d.k)?.toJSON(), _o: 0 })) continue;   // (the same object twice: one)
        const id = nextId(d.k, takenIn(d.ymap)), m = new Y.Map();
        d.type.set(id, m);
        for (const [f, v] of Object.entries(d.fields)) m.set(f, v);
        if (d.type === d.ymap.get('parts')) follow(d, id);
      }
      for (const d of due) {
        const now = d.type.get(d.k);
        if (d.ymap || !Array.isArray(now)) continue;
        const next = mergeList(d.base, d.mine, now, d.k === 'cables' ? takenIn(d.type._item.parent) : new Set());
        if (!same(next, now)) d.type.set(d.k, next);
      }
      due.length = 0;
      cables = [];
    });
  };
  for (const ymap of drawings.values()) if (ymap instanceof Y.Map && ymap.get('settings') instanceof Y.Map) for (const i of ymap.get('settings')._map.values()) if (!i.deleted) remember(i);
  doc.on('afterTransaction', onTransaction);
  doc.on('afterAllTransactions', onDone);
  return {
    take(bytes, apply) {
      made = Y.decodeUpdate(bytes).ds;
      try { apply(); } finally { made = null; }
    },
    off() { doc.off('afterTransaction', onTransaction); doc.off('afterAllTransactions', onDone); },
  };
}
