In detail:
- `fpga/s6/pack.js`: a MUXF7's I1 on the lower LUT (A or C), its I0 on the upper (B or D); a MUXF8's I1 on F7AMUX, its I0 on F7BMUX, as ISE's map (the order was inverted, every F7 / F8 select with it); nextpnr-himbaechel-spartan6 alike (#7491).
