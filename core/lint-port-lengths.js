// Silinx design checks - the lengths of a VHDL port map's connections (#10048): a vector connected to a port of another
// length, an error in every VHDL tool (the elaborator takes it, as Verilog does: it cuts the value, or fills it with 0s). One
// of the types' rules (core/lint-vhdl-types.js).
//
// As XST does, what is connected is measured against the port its instance sees, the component's when it is an instance of one,
// and the component's port against its entity's apart; one port has one message, the connection's first. The lengths are the
// elaborated design's, where each instance has its generics' values, and the component's as it declares them, of those values;
// one that is not known (of a slice that moves, of a run-time length) is said nothing of, nor is an instance of a Verilog
// module or one in a Verilog file. What an instance of no entity is connected to is not looked at: the elaborator's own error,
// module/entity not found.
import { valueOf, widthOf } from './vhdl-types-width.js';
import { typeMessage, written } from './vhdl-types-messages.js';

/** An elaborated type's length: { n, unit }; null of a std_logic, a number, an enumeration, and when it is not known. */
function lengthOf(t) {
  if (!t || t.moving) return null;
  const n = t.kind === 'logic' && !t.scalar ? t.w : t.kind === 'array' ? t.len : null;
  return Number.isInteger(n) ? { n, unit: t.kind === 'logic' ? 'bit' : 'element' } : null;
}
const nodeLength = x => (!x || x.len || x.dyn ? null : lengthOf(x.t));
const lower = s => String(s).toLowerCase();

/** The connections of the instances in VHDL files, of VHDL entities: [{ inst, port, part: the glue's name or null, want: the
 *  entity's length, got: the actual's }], each length null when it is not known. */
function connectionsOf(insts, isVhdl) {
  const out = [], byPlace = new Map();
  const key = (file, loc, port) => `${file}:${loc?.line}:${loc?.col}:${port}`;
  for (const i of insts) {
    if (!isVhdl(i.instFile) || i.blackbox || i.mod?.lang !== 'vhdl') continue;
    for (const c of i.connInfo || []) {
      byPlace.set(key(i.instFile, i.loc, c.port), i);
      out.push({ inst: i, port: c.port, part: null, want: lengthOf(c.t), got: nodeLength(c.node) });
    }
  }
  // (a port connected in parts, `p(7 downto 4) => x`: a process each, `p[7:4]<=` into the port and `p[7:4]=>` out of it)
  for (const p of insts.flatMap(i => i.procs || [])) {
    if (p.kind !== 'glue' || p.body?.k !== 'asg') continue;
    const [, part, port, dir] = /^((\w+)\W.*?)(<=|=>)$/.exec(p.name) || [], inst = port && byPlace.get(key(p.file, p.loc, port));
    if (!inst) continue;
    const { target, value } = p.body;
    out.push({ inst, port, part, ...(dir === '<=' ? { want: lengthOf(target.t), got: nodeLength(value) } : { want: nodeLength(value), got: lengthOf(target.t) }) });
  }
  return out;
}

const rootOf = (f) => { while (f.p) f = f.p; return f.n; };
/** The association of a port, or of a part of it, in an instance's port map. */
function association({ s, io }, port, part) {
  const plain = text => lower(text).replace(/\b(downto|to)\b|[^a-z0-9_]/g, '');
  const of = s.ports.filter((a, k) => (a.f ? rootOf(a.f) : io?.ports[k]?.name) === lower(port));
  return (part && of.find(a => a.f && plain(written(a.f)) === plain(part))) || of[0] || null;
}

/** An expression of the generics' values `env` (name -> number or null), null when it is not known. */
function evaluate(e, env) {
  if (e.k === 'int') return Number(e.v);
  if (e.k === 'paren') return evaluate(e.e, env);
  if (e.k === 'id') return env.get(e.n) ?? null;
  if (e.k !== 'chain') return null;
  let l = evaluate(e.first, env);
  for (const { o, e: x } of e.ops) {
    const r = evaluate(x, env);
    if (l == null || r == null || !['+', '-', '*', '/'].includes(o) || (o === '/' && !r)) return null;
    l = o === '+' ? l + r : o === '-' ? l - r : o === '*' ? l * r : Math.trunc(l / r);
  }
  return l;
}
const numberOf = ({ t, value }) => (t?.kind === 'int' && typeof value?.v === 'bigint' && !value.x ? Number(BigInt.asIntN(value.w, value.v)) : null);

/** What the component of an instance declares: { lengthOf(port), as: its generics have the values its entity was elaborated
 *  with }; null of an instance of no component. (A component's own default is the instance's value, which the elaborator does
 *  not give it: where it is another than the entity's, the elaborated lengths are not the instance's.) */
function componentOf(pass, { s, io, formals }, inst) {
  if (s.unit !== 'component' || !io) return null;
  const env = new Map(), entity = pass.units.get(`entity ${s.name}`)?.u;
  let as = true;
  for (const g of io.generics) {
    if (g.k !== 'obj') continue;
    const p = inst.params?.find(x => lower(x.name) === g.name), used = p ? numberOf(p) : null;
    if (p?.given) { env.set(g.name, used); continue; }
    const own = g.init ? valueOf(pass, g.init, formals).n : null, theirs = entity?.generics.find(x => x.name === g.name)?.init;
    env.set(g.name, own);
    const text = g.init && written(g.init);
    if (own != null ? own !== used : !text || !theirs || text !== written(theirs)) as = false;
  }
  return {
    as,
    lengthOf(port) {
      const d = io.ports.find(x => x.k === 'obj' && x.name === lower(port)), t = d && pass.declarer.sub(d.sub, formals);
      const w = t?.kind === 'array' ? widthOf(pass, { k: 'id', n: d.name, line: 0, col: 0 }, formals, t).width : null;
      const n = w ? w.n ?? evaluate(w.e, env) : null;
      return n != null && n >= 0 ? n : null;
    },
  };
}

/** The findings, as core/vhdl-types.js's: { file, line, col, rule, message }, one for each connection as written.
 *  `insts`: the elaborated design's instances; `passes`: checkVhdlTypes', which read their files. */
export function portLengthFindings(insts, passes) {
  const reads = new Map();   // a file -> { pass, at: an instance's line and label -> it, as written }
  for (const pass of passes) {
    for (const f of pass.files) if (f.std === pass.std) reads.set(f.path, { pass, at: new Map() });
    for (const x of pass.instances) if (reads.get(x.file)?.pass === pass) reads.get(x.file).at.set(`${x.s.from} ${x.s.label}`, x);
  }
  const out = new Map(), said = new Map(), components = new Map(), later = [];
  const add = (file, place, rule, d) => {
    const key = `${file}:${place.line}:${place.col}`;
    // (an instance made more than once, of other generics' values: said once)
    if (!out.has(key)) out.set(key, { file, line: place.line, col: place.col, rule, severity: 'error', message: typeMessage(rule, d) });
  };
  for (const { inst, port, part, want, got } of connectionsOf(insts, f => reads.has(f))) {
    const { pass, at: asWritten } = reads.get(inst.instFile);
    const at = asWritten.get(`${inst.loc?.line} ${lower(inst.name.split(/[.\]]/).pop())}`);
    if (!components.has(inst)) components.set(inst, at ? componentOf(pass, at, inst) : null);
    const c = components.get(inst), own = c && !part ? c.lengthOf(port) : null, entity = want && (!c || c.as) ? want.n : null;
    const seen = own ?? entity, unit = (want || got)?.unit;
    const place = () => (at && association(at, port, part)) || {};
    const d = { name: at?.s.name ?? inst.mod.name, param: port, port: seen, entity: part ? null : entity, unit };
    if (seen != null && got && (!want || want.unit === got.unit) && seen !== got.n) {
      const a = place();
      add(inst.instFile, a.e || inst.loc || { line: 1, col: 1 }, 'port-length', { ...d, at: a.e, part: part && a.f ? written(a.f) : '', actual: got.n });
      said.set(inst, (said.get(inst) || new Set()).add(port));
    } else if (own != null && entity != null && own !== entity) later.push({ inst, port, place, d });
  }
  for (const { inst, port, place, d } of later) {
    if (said.get(inst)?.has(port)) continue;
    const a = place();
    add(inst.instFile, a.f || a.e || inst.loc || { line: 1, col: 1 }, 'component-length', d);
  }
  return [...out.values()];
}
