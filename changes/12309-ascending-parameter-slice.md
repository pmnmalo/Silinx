In short:

- In VHDL, a function given a part of an ascending vector, `p(0 to k)`, whose length changes as it runs, reads the right bits of it.

In detail:

- **VHDL: a slice of an ascending parameter (#12309)**, `v(0 to 1)` in a function called with `p(0 to k)`, k a signal, was read as zeros, in the simulation and in the circuit, with no message:
  its two bounds were exchanged. A null one of constant bounds, `v(1 to 0)`, had elements; it has none. Test: lang-vhdl-parameter-length.
