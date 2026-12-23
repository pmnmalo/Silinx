// A design's outputs on the event-driven simulator, for the writers' comparisons (#9760): the reference of the
// translators' and of View C Model's, and the translation's own run.
import { Simulator } from '../../core/simulator.js';
import * as V from '../../core/values.js';
import { designOf } from '../compiled-diff.js';
import { vectors } from './writers-lib.mjs';

export const VECTORS = 24;

/** The elaborated design of a text; it throws, with the front end's message, when it is refused. */
export const elaborated = (path, lang, text, top) => designOf([{ path, lang, text }], top);

/** The input ports of an elaborated design but its clock: [{ name, w }]. */
export const inputsOf = (elab, clock) => elab.top.ports.filter((p) => p.dir === 'in' && p.name.toLowerCase() !== clock).map((p) => ({ name: p.name.toLowerCase(), w: p.sig.val.w }));

/** The input vectors of a design: a reset held in the first, then now and then. */
export function stimulus(design, elab, n = VECTORS) {
  const vecs = vectors(inputsOf(elab, design.clock), n, design.text.length);
  if (design.reset) vecs.forEach((v, k) => { v[design.reset] = k === 0 || k === 13 ? 1n : 0n; });
  return vecs;
}

/** The output's bits after each vector (after the clock's rising edge, when it has a clock): { port: [text of bits] }. */
export function simulated(elab, clock, vecs) {
  const sim = new Simulator(elab, {});
  const port = new Map(elab.top.ports.map((p) => [p.name.toLowerCase(), p]));
  const sig = (name) => port.get(name).sig;
  const signs = new Map([...port].map(([n, p]) => [n, !!p.sig.val.s]));
  const outs = [...port].filter(([, p]) => p.dir !== 'in').map(([n]) => n);
  const rows = Object.fromEntries(outs.map((n) => [n, []]));
  const force = (n, v, w) => sim.force(sig(n), V.withSign(V.fromInt(v, w, false), signs.get(n)));
  vecs.forEach((v, k) => {
    if (clock) force(clock, 0n, 1);
    for (const [n, x] of Object.entries(v)) force(n, x, sig(n).val.w);
    sim.run((2 * k + 1) * 1000);
    if (clock) { force(clock, 1n, 1); sim.run((2 * k + 2) * 1000); }
    for (const n of outs) rows[n].push(V.toBin(sig(n).val));
  });
  return rows;
}

/** A vector as text: a = 8'h1f, … */
export const shown = (v) => Object.entries(v).map(([n, x]) => `${n} = 0x${x.toString(16)}`).join(', ');
