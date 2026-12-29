// Silinx HLS (#10760, #10828): where C lays out the members of a struct in memory, for an AXI master's addresses (core/c-axi.js) and
// the words a struct's array on one is made of (core/c-aggregate.js). Isomorphic ES module: no DOM and no Node APIs.
//
//   sizeOf(shape, bytes) -> the struct's size, in bytes
//   layoutOf(shape, bytes) -> Map(member -> { off, stride, steps })
//   placeOf(its layout, i) -> the byte of the element i of a member's memory

/** The members in C's order, each at its own alignment, the end at the largest's. */
function lay(members, bytes) {
  let at = 0, align = 1;
  const inside = [];
  for (const m of members) {
    const s = m.members ? lay(m.members, bytes) : { size: bytes.get(m.name), align: bytes.get(m.name), inside: [{ name: m.name, off: 0, dims: [] }] };
    at = Math.ceil(at / s.align) * s.align;
    for (const x of s.inside) inside.push({ name: x.name, off: at + x.off, dims: [...x.dims, { n: m.n, stride: s.size }] });
    at += s.size * m.n;
    align = Math.max(align, s.align);
  }
  return { size: Math.ceil(at / align) * align, align, inside };
}

/** A struct's size in bytes, its sizeof. */
export const sizeOf = (shape, bytes) => lay(shape, bytes).size;

/** Its alignment, in bytes: its largest member's. */
export const alignOf = (shape, bytes) => lay(shape, bytes).align;

/** Where C lays a struct's members out (shape: core/c-struct.js's; bytes: each one's element's): Map(name -> { off, stride,
 *  steps }): the element i of its memory at off + i * stride, and, for each step { n, stride } from the innermost, an array n of
 *  those before it: the elements of an array member, n a struct, the structs a stride apart. */
export function layoutOf(shape, bytes) {
  const out = new Map();
  const { size, inside } = lay(shape, bytes);
  for (const x of inside) {
    // (an array of one is none; one whose next element follows its last, one array with it)
    const steps = [];
    let stride = null, n = 1;
    for (const d of [...x.dims, { n: Infinity, stride: size }]) {
      if (d.n === 1) continue;
      if (stride === null) [stride, n] = [d.stride, d.n];
      else if (d.stride === n * (steps.at(-1)?.stride ?? stride)) n *= d.n;
      else { steps.push({ n, stride: d.stride }); n = d.n; }
    }
    out.set(x.name, { off: x.off, stride, steps });
  }
  return out;
}

/** The byte of the element i of a member's memory. */
export function placeOf({ off, stride, steps }, i) {
  let at = off, s = stride, q = i;
  for (const x of steps) { at += (q % x.n) * s; q = Math.floor(q / x.n); s = x.stride; }
  return at + q * s;
}
