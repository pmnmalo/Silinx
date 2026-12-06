In short:
- Spartan-6 designs with wide multiplexers (the traffic and lock examples among them) work on the board: every MUXF7 and MUXF8 picked the wrong input.

In detail:
- Spartan-6 packing: a MUXF7's I1 on the lower LUT (A or C) and its I0 on the upper (B or D), a MUXF8's I1 on F7AMUX and its I0 on F7BMUX, as ISE's map puts them (its RAM128X1S's and RAM256X1S's halves, research/s6/measured/mem.json); the order was the opposite in Silinx's Map and nextpnr's, inverting every F7 / F8 select in a design ISE's DRC still passed. Reported in #7148 (#7491).
