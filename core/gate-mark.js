// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the console says of a git command stopped before its files passed the import gate (server/gate-mark.js). Isomorphic.
const OPS = { pull: 'Pull', merge: 'Merge Branch', switch: 'Switch Branch' };
/** The project `name` made untrusted: `why`, what the gate says of the files that came. */
export const gateStopped = (name, op, why) => `WARNING: Project "${name}": ${OPS[op]} stopped halfway (${why}): untrusted until you trust it again.`;
/** The project `name` untrusted while a command that may be under way, another computer's, has not ended. */
export const gateUnsure = (name, op) => `WARNING: Project "${name}": a ${OPS[op]} that another computer began may be under way: untrusted until it ends, or until you trust it again.`;
export const gateNote = w => `WARNING: ${w}`;
