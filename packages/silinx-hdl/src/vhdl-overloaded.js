// The functions of IEEE's packages that a design may declare for its own types beside the package's (#11989): of a call with
// arguments of none of the design's, the front end calls the package's (packageCall), and the type pass counts on
// it (core/vhdl-types-called.js). A module of its own, with nothing imported: the pass reads it with no elaborator,
// and it is in no cycle of the elaborator's modules.
export const PACKAGE_OVERLOADED = new Set(`to_integer to_unsigned to_signed resize shift_left shift_right rotate_left rotate_right std_match to_01 to_x01 to_bit to_bitvector
to_stdulogic to_stdlogicvector to_stdulogicvector conv_integer conv_unsigned conv_signed conv_std_logic_vector ext sxt`.split(/\s+/));

/** Whether the call of a package's function `name` is of none of the design's own (entry, its overloads): each has other
 *  parameters in number or, by what is known of the arguments, in kind, sign or type mark. The package's is then the one called.
 *  by: the elaborator's, handed in by elab-expr.js: { bind: an argument -> its node, elabType, argType, sameType, refused: is this error the design's? } */
export function packageCall(E, entry, name, rawArgs, by) {
  if (E.lang !== 'vhdl' || !PACKAGE_OVERLOADED.has(name) || rawArgs.some(a => a?.named !== undefined)) return false;
  let acts = null;
  const other = (alt) => {
    const ps = alt.decl.params;
    if (rawArgs.length > ps.length || ps.some((p, k) => k >= rawArgs.length && !p.default)) return true;
    acts ??= rawArgs.map(a => (a?.op === 'aggregate' ? null : by.bind(a)));
    return acts.some((n, k) => {
      if (!n || n.t.kind === 'str' || n.k === 'str' || (rawArgs[k].op === 'lit' && rawArgs[k].scalar)) return false;   // (a literal has no type of its own)
      const pt = by.elabType(alt.E, ps[k].type, true);
      if (rawArgs[k].op === 'qualified' && rawArgs[k].type === 'character') return !pt.char;   // (its '1' is held as a std_logic's)
      if (pt.kind !== n.t.kind) return true;
      if (pt.kind !== 'logic') return false;
      if (!!pt.scalar !== !!n.t.scalar) return n.t.scalar || n.t.w !== 1;
      const at = pt.scalar || n.bare ? null : by.argType(n);
      return !!at && !by.sameType(at, pt);
    });
  };
  try { return (entry.alts ?? [entry]).every(other); } catch (e) {
    if (by.refused(e)) return false;
    throw e;
  }
}
