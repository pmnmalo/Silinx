In short:

- **7-series boards:** a design with a shift register of more than 32 bits places and routes; it stopped on "No wire found for port
  Q31".

In detail:

- **Long shift registers on the 7-series (#10354):** the Silinx toolchain now places and routes them, whether read at the end, at
  several places or at a variable address. A register read at a variable address takes one LUT more for each 32 bits after the first,
  and Place & Route's log says how many.
