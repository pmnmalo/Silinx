// One change of a shared document as it comes (a Yjs update), taken apart (#12001): what it adds without what it deletes.
import * as Y from 'yjs';

/** The update `bytes` with what it adds only: its deletions `ds` (Y.decodeUpdate(bytes).ds), which are its last part, none. As it came
 *  when that part is not what Yjs writes for them, nothing cut from it then. */
export function withoutDeletions(bytes, ds) {
  const last = Y.encodeSnapshot(Y.createSnapshot(ds, new Map())).subarray(0, -1);   // (then its state vector, none: one byte)
  const end = bytes.length - last.length;
  if (end < 1 || last.some((b, i) => b !== bytes[end + i])) return bytes;
  const out = new Uint8Array(end + 1);   // (no deletions: a 0)
  out.set(bytes.subarray(0, end));
  return out;
}
