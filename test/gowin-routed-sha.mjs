// The SHA-256 of a design routed by nextpnr-himbaechel-gowin, for the examples' references (test/fixtures/gowin-pack/): without the
// `src` attributes, the lines of the Verilog each cell and net comes from, which move with any change to the Verilog written above
// them while the design, and its .fs, stay the same (#9898).
import crypto from 'node:crypto';

/** routed: open/routed.json's text or bytes. */
export function routedSha(routed) {
  const bare = JSON.stringify(JSON.parse(routed), (k, v) => { if (k !== 'attributes' || !v) return v; const { src, ...rest } = v; return rest; });
  return crypto.createHash('sha256').update(bare).digest('hex');
}
