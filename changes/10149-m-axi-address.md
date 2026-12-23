In short:

- **Silinx HLS: an `m_axi` array reaches every element the C does**, also past a `depth=` too small, as in Vitis HLS. It read and wrote other
  elements, with no warning.

In detail:

- **The address of an `m_axi` array (#10149)** had only the bits `depth=` needs: with `depth=4`, `a[4]` reached `a[0]`. It now has the index's
  whole value and sign, for arrays of structs and `DATAFLOW` processes too. The co-simulation's memory is as long as the C's array. The cycles
  are the same; a loop's address takes some more LUTs and flip-flops, and one
  made by a multiplication more multiplier blocks. An `ap_memory` keeps the address of its depth.
