In detail:

- **SystemVerilog's concatenation assigned to an unpacked array (#10462)**, `q <= {x, q[0:2]}`, a shift register of vectors, was taken as a concatenation of bits: the
  simulation ended in an internal error and the synthesis refused it. It gives the array now, its parts' elements left to right, simulated and synthesized, as VHDL's `&`
  does. A wrong number of elements, or an unpacked array in a concatenation of bits, is an error at its line.
