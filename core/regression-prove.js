// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A regression's proof (#8704, core/regression.js's `prove`): a formal item's check run by Verify's functions (an
// equivalence, the module's assertions, a drawing's property), its counterexample not written, its messages Verify's
// warnings and errors (at most 3): the MCP's regression (server/mcp-regression.js) and the interface's Run Regression
// (web/js/regression-run.js) alike, each giving its Yosys (`run`) and its drawings (`drawingOf`).
import { verifyEquivalence, verifyMessages, VERIFY_DEPTH } from './verify.js';
import { verifyAssertions, assertMessages } from './verify-assert.js';
import { verifyProperty, propertyMessages } from './verify-props.js';

const MESSAGES_MAX = 3;

/** The proof of the check `c` (regressionChecks') on the simulation's sources `srcs` (Verify's: its counterexample
 *  benches left out): { status (proved, bounded, failed, timeout, error), messages }. `run`: Yosys; `drawingOf(module)`:
 *  the state diagram's or ASM chart's model of a property's module. */
export async function proveCheck(c, { srcs, run, drawingOf }) {
  const p = c.proof, depth = p.depth ?? VERIFY_DEPTH;
  let r, messages;
  if (p.proof === 'equivalence') {
    r = await verifyEquivalence(srcs, { top: c.module, reference: p.reference, depth, run });
    messages = verifyMessages(r);
  } else if (p.proof === 'assertions') {
    r = await verifyAssertions(srcs, { top: c.module, depth, run });
    messages = assertMessages(r);
  } else {
    const drawing = await drawingOf(c.module);
    r = await verifyProperty(srcs, { drawing, property: p.property === 'exclusive' ? { kind: 'exclusive', outputs: p.outputs } : { kind: p.property, state: p.state }, depth, run });
    messages = propertyMessages(r);
  }
  return { status: r.status, messages: messages.filter(m => m.kind === 'err' || m.kind === 'warn').map(m => m.text.trim()).filter(t => !/^Process "/.test(t)).slice(0, MESSAGES_MAX) };
}
