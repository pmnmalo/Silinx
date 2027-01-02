// The characters of VHDL's `character` that have a name in place of a literal (IEEE 1076-1993, 14.2): [name, its code].
const LOW = 'nul soh stx etx eot enq ack bel bs ht lf vt ff cr so si dle dc1 dc2 dc3 dc4 nak syn etb can em sub esc fsp gsp rsp usp'.split(' ');

export const CONTROLS = [...LOW.map((n, i) => [n, i]), ['del', 127], ...Array.from({ length: 32 }, (_, i) => [`c${128 + i}`, 128 + i])];
