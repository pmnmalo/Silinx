In short:

- **Silinx HLS: an `m_axi` master reads and writes at the same time**, and asks for the next burst before the loop needs it: a loop that
  copies 40 words over the bus takes 73 cycles, from 152.

In detail:

- **The `m_axi` master's reads and writes at once (part of #2613):** its reads and its writes were one state machine, one burst at a
  time, the module waiting while a buffer was written out. The read and the write channels now run by themselves
  (`core/c-axi-master.js`): the next half of a read buffer asked when the reads come within half a buffer of the last element asked,
  half a write buffer written out while the next writes come, up to four bursts not answered. A read waits for the writes of its
  beats, and a write for a beat on its way, so the C's order stays. The buffers are the same size.
- **What it costs:** 150 to 190 register bits more a bus read and written, about 40 a bus only written, 30 a bus only read: a real cost on
  a small board. A bus with nothing to do at once (single elements, `*p`, or a few elements only read or only written) keeps the
  master of one burst at a time (`core/c-axi-master-one.js`), with not a register more.
- **The corpus's 22 designs with `m_axi`, recorded again:** 16 take fewer cycles, 6 the same, none more: `interface-memory-lmem-2rw` 22836 to
  16483, `modeling-using-array-stencil-1d` 32927 to 10087, `modeling-using-array-stencil-2d` 57388 to 37436, `interface-memory-burst-rw`
  10334 to 8394. Four other
  designs' figures, older than their hardware, are recorded again too: they are not gains of this change.
