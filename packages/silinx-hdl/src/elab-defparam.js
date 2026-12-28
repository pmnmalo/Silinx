// The Verilog defparams that no instance below their module takes (#11210; IEEE 1800-2017 23.10.1, 23.8): by a path from the top module or
// upwards (defparam top.v.P = 5), or of a parameter of their own module (defparam A = 3). The instance named may be elaborated already,
// so the design is elaborated again with their values, until none changes; elab-instance.js gives them to the instances (withDefparams).

const PASSES = 8;

/** The instance and the parameter that the open defparam dp names, { path, param }: from its own module upwards; null for none. */
function targetOf({ inst, names }, instances) {
  if (names.length === 1) return { path: inst.path, param: names[0] };
  const param = names.at(-1), rest = names.slice(0, -1), at = inst.path.split('.');
  for (let k = at.length; k > 0; k--) {
    const path = at.slice(0, k).join('.'), up = instances.get(path);
    if (!up) continue;   // (a generate block's part of the path)
    // (an instance in it, or itself: by its instance's name, or its module's)
    for (const p of [[path, ...rest], ...(rest[0] === up.name || rest[0] === up.mod?.name ? [[path, ...rest.slice(1)]] : [])]) {
      if (instances.has(p.join('.'))) return { path: p.join('.'), param };
    }
  }
  return null;
}

/** The parameter of the module mod that a defparam names. */
const paramOf = (mod, name) => mod.params.find(p => !p.local && p.name === name) || (mod.lang === 'vhdl' && mod.params.find(p => p.name.toLowerCase() === name.toLowerCase())) || null;

const textOf = v => (v.str !== undefined ? `"${v.str}"` : `${v.v} ${v.x} ${v.w} ${v.real ?? ''}`);
const keysOf = given => new Map([...given || []].flatMap(([path, ps]) => [...ps].map(([p, { key }]) => [`${path}.${p}`, key])));

/** What tells a change of the value of the open defparam dp for the parameter p of inst: it, and as wide as the parameter (#11137), whose carry
 *  may change alone. Nothing it says stays in design: what is given says it. */
function keyOf(dp, p, inst, design) {
  const own = textOf(dp.val), t = p.type && !p.type.signedOnly && inst.params?.find(x => x.name === p.name)?.t, n = design.diags.length;
  if (!t?.w || t.w <= dp.t?.w) return own;
  try { return `${own} ${textOf(dp.sized.at(t))}`; } catch { return own; } finally { design.diags.length = n; }
}

/**
 * The design elaborated, with its open defparams applied: again(opts) elaborates it once more, opts.defparams the values
 * (a Map: an instance's path to a Map of its parameters' { val, t, sized, key }). One that names nothing is a warning.
 */
export function settleDefparams(design, opts, again) {
  const open = design.openDefparams;
  delete design.openDefparams;
  if (!open || !design.top) return design;
  const instances = new Map(), said = [], given = new Map(), from = new Map();
  let unknown = false;   // (a module that is not in the design: what names an instance in it is not said)
  const add = inst => { instances.set(inst.path, inst); if (inst.blackbox) unknown = true; inst.children?.forEach(add); };
  add(design.top);
  const say = (dp, message, severity = 'warning') => said.push({ file: dp.file, line: dp.it.loc?.line || 1, col: dp.it.loc?.col || 1, severity, message });
  // (the one of the module nearest the top last: its value stays)
  const depth = dp => dp.inst.path.split('.').length;
  for (const dp of [...open].sort((a, b) => depth(b) - depth(a))) {
    const to = targetOf(dp, instances), mod = to && instances.get(to.path).mod;
    if (!mod) { if (!unknown) say(dp, `defparam '${dp.it.path}': there is no such instance, ignored`); continue; }
    if (dp.prefix && !`${to.path}.`.startsWith(`${dp.inst.path}.${dp.prefix}`)) { say(dp, `defparam '${dp.it.path}': in a generate block, it reaches only the instances of that block, ignored`); continue; }
    const p = paramOf(mod, to.param);
    if (!p) { say(dp, `defparam: module '${mod.name}' has no parameter '${to.param}'`, 'error'); continue; }
    if (!given.has(to.path)) given.set(to.path, new Map());
    given.get(to.path).set(p.name, { val: dp.val, t: dp.t, sized: dp.sized, key: keyOf(dp, p, instances.get(to.path), design) });
    from.set(`${to.path}.${p.name}`, dp);
  }
  const now = keysOf(given), before = keysOf(opts.defparams), changed = [...new Set([...now.keys(), ...before.keys()])].filter(k => now.get(k) !== before.get(k));
  const pass = opts.defparamPass || 0;
  if (changed.length && pass < PASSES) return again({ ...opts, defparams: given, defparamPass: pass + 1 });
  for (const k of changed) if (from.has(k)) say(from.get(k), `defparam '${from.get(k).it.path}': its value depends on itself`, 'error');
  design.diags.push(...said);
  return design;
}
