In detail:

- **SystemVerilog: a part of an element of a queue, of a dynamic or of an associative array is written (#10467).** A struct's member, `q[0].n = 9`, stopped the simulation
  with `invalid assignment target svq`; the bits of an associative array's vector, `m[3][3:0] = 9`, changed nothing, with no message.
