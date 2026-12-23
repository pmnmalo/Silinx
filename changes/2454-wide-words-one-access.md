In short:

- **Silinx HLS: `ARRAY_RESHAPE` makes a pipelined loop faster**: the elements of a wide word are read, or written, in one access. A
  loop over 8 rows of 4 elements takes 11 cycles, from 99.

In detail:

- **A pipelined loop's accesses to one wide word made one (part of #2454):** `#pragma HLS ARRAY_RESHAPE type=cyclic factor=N` made the
  memory of wide words, and a pipelined loop still accessed it an element at a time. The inner loop is now unrolled when each
  element's place in the word is proved (`core/c-bank-proof.js`, as a partitioned array's memory is, #2249), and the elements of one word are
  one read or one write; a word written in part is read first, its others kept. Over `m_axi` 39 cycles, from 135. An element not
  proved, or `type=block`, is accessed as before. On a Spartan-3E the loop over two memories takes 191 LUTs and 306 flip-flops, from 348 and 106. The limit
  of multiplier blocks and LUTs of #2249 holds here too.
