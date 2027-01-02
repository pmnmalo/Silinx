// The VHDL type pass's scopes (#9697): the names a place sees, its packages' too, and the declarations as types.
//
// A declaration in a scope: { d: 'obj', t } an object of type t, { d: 'type', t }, { d: 'lit', t } an enumeration
// literal, { d: 'fn', name, params: [{ name, t, opt }], ret } a subprogram (ret null: a procedure), { d: 'unit', t } a
// physical unit, { d: 'comp', io } a component, { d: 'pkg', scope }, { d: 'any' } what is not followed.
import { ANY, isInt } from './vhdl-types-ops.js';

const overloads = d => d.d === 'fn' || d.d === 'lit';
// (VHDL-2008's functions of every scalar type, and of an array of one, declared with the type: IEEE 1076-2008, 5.2.6 and 5.3.2)
const EXTREMES = new Set(['minimum', 'maximum']), SCALAR = new Set(['enum', 'int', 'real', 'phys']);
const ofScalars = t => SCALAR.has(t.kind) || (t.kind === 'array' && t.index.length === 1 && SCALAR.has(t.elem.kind));

export class Scope {
  constructor(parent, world) {
    this.parent = parent;
    this.world = world;
    this.names = new Map();
    this.imports = [];
    this.found = new Map();
    this.unknown = false;   // (a package used that is not known: a name or an operator not found may be its)
  }
  add(name, d) {
    const at = this.names.get(name);
    if (at) at.push(d); else this.names.set(name, [d]);
    this.found.clear();
    return d;
  }
  /** Whether a package the scope sees is not known. */
  get open() { for (let s = this; s; s = s.parent) if (s.unknown) return true; return false; }

  /** The declarations of `name` seen here: one object, type…, or every overload of a subprogram or a literal; []: none. */
  lookup(name) {
    let r = this.found.get(name);
    if (!r) this.found.set(name, r = this.find(name));
    // (beside those that a package or the design declares; with none of these, nothing is said of the call)
    if (!EXTREMES.has(name) || !r.length || !r.every(d => d.d === 'fn')) return r;
    return [...r, ...this.world.ordered.filter(t => !r.some(f => f.params.length === 2 && f.params.every(p => p.t === t)))
      .map(t => ({ d: 'fn', name, params: ['l', 'r'].map(n => ({ name: n, t, opt: false })), ret: t, file: null, own: true }))];
  }
  find(name) {
    const out = [];
    for (let s = this; s; s = s.parent) {
      for (const d of s.names.get(name) || []) {
        if (overloads(d)) out.push(d);
        else if (!out.length) return [d];
        else return out;
      }
    }
    // (by a use clause: seen where no declaration of the place hides it)
    const used = new Set();
    for (let s = this; s; s = s.parent) for (const { from, name: only } of s.imports) {
      if (only === null || only === name) for (const d of from.names.get(name) || []) used.add(d);
    }
    const others = [...used].filter(d => !overloads(d));
    if (!others.length) return [...out, ...used];
    if (out.length) return out;
    // (two packages' declarations of one name, numeric_std's and std_logic_arith's unsigned: neither is seen, 10.4)
    return others.length === used.size && new Set(others.map(d => d.t || d)).size === 1 ? [others[0]] : [{ d: 'any' }];
  }
}

const logicName = { std_ulogic: 'std_logic', unresolved_unsigned: 'unsigned', unresolved_signed: 'signed' };

/** The declarations of a region read into its scope (`w`: the pass, core/vhdl-types.js, which types the expressions). */
export class Declarer {
  constructor(w) { this.w = w; }

  /** The type of a subtype indication, its constraint checked. */
  sub(sub, scope) {
    if (!sub || sub.k !== 'sub') return ANY;
    const seen = this.w.types.get(sub);
    if (seen) return seen;
    const den = this.w.den(sub.mark, scope);
    const t = den.type || ANY;
    this.w.types.set(sub, t);
    if (sub.r) this.w.checkRange(sub.r, t, scope);
    if (t.kind === 'array') sub.con.slice(0, t.index.length).forEach((a, k) => a.e && this.w.checkRange(a.e, t.index[k], scope));
    else if (sub.con.length && t.kind === 'any') for (const a of sub.con) if (a.e && a.e.k !== 'sub') this.w.value(a.e, scope);
    return t;
  }

  declare(d, scope) {
    this.read(d, scope);
    // (its own node and scope kept with it, for its bounds: core/vhdl-types-width.js)
    if (!d.name || !['obj', 'type', 'subtype', 'fn'].includes(d.k)) return;
    const made = scope.names.get(d.name)?.at(-1);
    if (made) Object.assign(made, { node: d, at: scope });
    if (d.k === 'type' && d.def && made?.t) made.t.def = { node: d.def, at: scope };
  }
  read(d, scope) {
    switch (d.k) {
      case 'obj': scope.add(d.name, { d: 'obj', t: this.sub(d.sub, scope), cls: d.cls, dir: d.dir }); break;
      case 'type': this.type(d, scope); break;
      case 'subtype': scope.add(d.name, { d: 'type', t: this.sub(d.sub, scope) }); break;
      case 'fn': this.w.called.add(scope.add(d.name, { d: 'fn', name: d.name, params: this.params(d.params, scope), ret: d.ret ? this.sub(d.ret, scope) : null, node: d, file: this.w.file }));   // (file: null, a standard package's)
        break;
      case 'comp': scope.add(d.name, { d: 'comp', node: d, scope }); break;
      case 'attr': scope.add(`'${d.name}`, { d: 'attr', t: this.sub(d.sub, scope) }); break;
      case 'alias': this.alias(d, scope); break;
      case 'use': for (const u of d.uses) this.use(u, scope); break;
      case 'any': if (d.name) scope.add(d.name, { d: 'any' }); break;
      default:
    }
  }
  params(list, scope) { return list.map(p => ({ name: p.name, t: this.sub(p.sub, scope), opt: !!p.init, cls: p.cls, dir: p.dir })); }

  alias(d, scope) {
    if (d.sub) { scope.add(d.name, { d: 'obj', t: this.sub(d.sub, scope) }); return; }
    const den = this.w.den(d.e, scope);
    if (den.type) scope.add(d.name, { d: 'type', t: den.type });
    else if (den.fns) for (const f of den.fns) scope.add(d.name, f);
    else {
      const set = this.w.value(d.e, scope);
      scope.add(d.name, { d: 'obj', t: set.length === 1 ? set[0] : ANY });
    }
  }

  type({ name, def }, scope) {
    const before = (scope.names.get(name) || []).find(x => x.d === 'type' && x.t.kind === 'incomplete');
    const t = before ? before.t : { kind: 'incomplete', name: logicName[name] || name };
    if (!before) scope.add(name, { d: 'type', t });
    if (!def) return;
    switch (def.k) {
      case 'enum':
        Object.assign(t, { kind: 'enum', lits: new Set(def.lits), logic: name === 'std_ulogic' });
        for (const l of def.lits) scope.add(l, { d: 'lit', name: l, t });
        break;
      case 'range': {
        const set = this.w.rangeTypes(def.r, scope);
        t.kind = set.some(isInt) ? 'int' : set.some(x => x.kind === 'real' || x.kind === 'ureal') ? 'real' : 'any';
        break;
      }
      case 'phys': t.kind = 'phys'; for (const u of def.units) scope.add(u, { d: 'unit', t }); break;
      case 'array': {
        const index = def.index.map(i => this.w.indexType(i, scope));
        Object.assign(t, { kind: 'array', index, elem: this.sub(def.elem, scope) });
        // (VHDL-2008's std_logic_vector is a subtype of std_ulogic_vector: the name everybody writes)
        if (name === 'std_ulogic_vector' && this.w.std === '2008') t.name = 'std_logic_vector';
        break;
      }
      case 'record': Object.assign(t, { kind: 'record', fields: new Map(def.fields.map(f => [f.name, this.sub(f.sub, scope)])) }); break;
      case 'access': Object.assign(t, { kind: 'access', to: this.sub(def.sub, scope) }); break;
      case 'file': t.kind = 'file'; break;
      default: t.kind = 'any';
    }
    if (this.w.std === '2008' && ofScalars(t)) this.w.ordered.push(t);
  }

  /** A use clause: lib.pkg, lib.pkg.all, lib.pkg.name. */
  use(e, scope) {
    const path = [];
    for (let x = e; x; x = x.p) { if (x.k !== 'sel' && x.k !== 'id') { scope.unknown = true; return; } path.unshift(x.n); }
    let pkg = null, rest = [];
    if (path.length > 1) { pkg = this.w.packageScope(path[0], path[1]); rest = path.slice(2); }
    if (!pkg && path.length > 1) { pkg = this.w.packageScope('work', path[0]); rest = path.slice(1); }   // (use pkg.all)
    if (!pkg) { if (!this.w.noOperators(path[0])) scope.unknown = true; return; }
    const name = path[path.length - rest.length - 1];
    if (!scope.names.has(name)) scope.add(name, { d: 'pkg', scope: pkg });
    if (rest.length) scope.imports.push({ from: pkg, name: rest[0] === 'all' ? null : rest[0] });
    // (a type used by its name alone brings its literals: VHDL-2008's rule, and what most tools do)
    if (rest.length && rest[0] !== 'all') for (const d of pkg.names.get(rest[0]) || []) if (d.t?.lits) for (const l of d.t.lits) scope.imports.push({ from: pkg, name: l });
    scope.found.clear();
    if (pkg.unknown) scope.unknown = true;
  }
}
