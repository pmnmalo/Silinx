In short:

- **Silinx HLS: a pipelined loop whose iterations reach the same element of a memory gives the C's results.** `b[n] = b[n] * …` in a
  pipelined loop could read the element before the iteration before had written it, with no warning. The loop now takes the
  II its accesses need, and a warning says which.

In detail:

- **A pipeline's iterations in the C's order on a memory (#9794):** a read and a write through one index were taken as never meeting across
  iterations, whatever the index: one the loop does not change, one read from a memory, a narrow variable that wraps. Now only an
  index proved to move by a constant at every iteration is, or one of a counter set back by its own value, for its cycle's
  iterations (`core/c-iter-apart.js`). A later iteration's write is also ordered
  after this one's read and after this one's write, which were not checked. `#pragma HLS DEPENDENCE … inter false` frees them as
  before (its `WAW` too), and the exact scheduler (`core/c-ilp-modulo.js`) has the same rules.
