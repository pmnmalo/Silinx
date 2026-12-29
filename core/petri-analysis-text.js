// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a Petri net's Analysis says (#188), its words (#8613: out of web/js/petri-sim.js's renderAnalysis, for the MCP
// server's related_view analysis to say what the editor's Analysis panel says): the token game's markings, its
// properties, each place's bound, each transition's liveness, the deadlocks, the invariants and the reachability graph, of
// core/petri-analysis.js analyzePetri's result.

/** A marking as the panel writes it: each place's name and tokens. */
export const markingText = (model, mk) => model.places.map(p => `${p.name}=${mk[p.id] || 0}`).join('  ');
// a weighted sum of places or transitions by their names (an invariant)
const sum = (w, list) => Object.entries(w).map(([id, k]) => `${k > 1 ? `${k}·` : ''}${list.find(x => x.id === id)?.name ?? id}`).join(' + ');

/** The Analysis of `model` (normalized) from `a` (analyzePetri's): { summary, props: [{ name, text, ok }] (ok: true, false
 *  or null, said plainly), places: [{ id, name, most, capacity, bits }], transitions: [{ id, name, text, ok }], deadlocks:
 *  [{ marking, text, after }], pInvariants, tInvariants (their lines; null: too many to compute), graph: { title, lines } }. */
export function analysisText(model, a) {
  const states = a.states.length;
  const maxB = Math.max(0, ...Object.values(a.bounds)), part = a.truncated;   // (part: what was not found is not said absent, #10795)
  const nameOf = ids => [ids].flat().map(id => model.transitions.find(t => t.id === id)?.name).join('+');   // (a clock step's several, #10818)
  return {
    summary: `The token game${a.clockSteps ? ' and the clock step' : ''}, whatever the inputs (the guards are not taken into account): ${states}${a.truncated ? '+' : ''} reachable marking${states === 1 ? '' : 's'}${a.truncated ? ` (stopped at ${states}: the results are partial)` : ''}.`,
    props: [
      { name: 'Bounded', ...(a.mostKnown ? { ok: true, text: a.safe ? 'safe (at most 1 token in each place)' : `${maxB}-bounded` } : { ok: null, text: `unknown (partial graph): at most ${maxB} token${maxB === 1 ? '' : 's'} in a place in the markings explored` }) },
      { name: 'Deadlocks', ...(part && !a.deadlockCount ? { ok: null, text: 'none in the markings explored (partial graph)' } : a.deadlockCount ? { ok: false, text: `${part ? 'at least ' : ''}${a.deadlockCount} reachable marking${a.deadlockCount === 1 ? '' : 's'} where no transition can fire` } : { ok: true, text: 'none' }) },
      { name: 'Live', ...(a.truncated ? { ok: null, text: 'unknown (partial graph)' } : a.live ? { ok: true, text: 'yes: every transition can always fire again' } : { ok: false, text: model.transitions.length ? 'no' : 'no: the net has no transitions' }) },
      { name: 'Reversible', ...(a.reversible == null ? { ok: null, text: 'unknown (partial graph)' } : a.reversible ? { ok: true, text: 'yes: the initial marking can always be reached again' } : { ok: false, text: 'no' }) },
      { name: 'Conservative', ...(a.conservative ? { ok: true, text: 'yes: every place is in a P-invariant' } : a.conservative == null ? { ok: null, text: 'unknown (too many invariants to compute)' } : { ok: null, text: 'no' }) },
    ],
    places: model.places.map(p => {
      const b = a.bounds[p.id], more = part && b < p.capacity ? ' or more' : '';   // (at its capacity, no more)
      return { id: p.id, name: p.name, most: `${b}${more}`, capacity: String(p.capacity) + (b >= p.capacity && p.capacity > 0 ? ' (reached)' : ''), bits: (b > 1 ? `${Math.ceil(Math.log2(b + 1))} bits` : '1 flip-flop') + more };
    }),
    transitions: model.transitions.map(t => {
      const l = a.liveness[t.id];
      return { id: t.id, name: t.name, ...(l === 'unknown' ? { ok: null, text: 'did not fire in the markings explored' } : l === 'dead' ? { ok: false, text: 'never fires' } : l === 'live' ? { ok: true, text: 'live' } : { ok: null, text: part ? 'can fire; always again: unknown' : 'can fire, but not always again' }) };
    }),
    deadlocks: a.deadlocks.map(d => ({ marking: d.marking, text: markingText(model, d.marking), after: d.path.length ? `${d.path.map(nameOf).join(', ')}${d.gameOnly ? ' (in the token game, not by the clock step)' : ''}` : 'nothing (the initial marking)' })),
    pInvariants: a.pInvariants == null ? null : a.pInvariants.map(v => `${sum(v.weights, model.places)} = ${v.tokens}`),
    tInvariants: a.tInvariants == null ? null : a.tInvariants.map(v => sum(v, model.transitions)),
    graph: {
      title: `Reachability graph${states > 200 ? ' (the first 200 markings)' : ''}`,
      lines: a.states.slice(0, 200).map(st => markingText(model, st.marking) + (st.succ.length ? `  →  ${st.succ.map(e => `${nameOf(e.step || e.transition)}: M${e.to}`).join(', ')}${st.partial ? ', …' : ''}` : st.partial ? '  →  …' : '  (deadlock)')),
    },
  };
}
