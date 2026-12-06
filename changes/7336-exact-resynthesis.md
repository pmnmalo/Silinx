In detail:

- Exact resynthesis of small windows (#7336, the research line #6091): `scripts/exact-resynth.mjs` grows windows of a mapped LUT netlist (a few LUTs, inputs and outputs) and asks CP-SAT (`scripts/exact-resynth.py`, OR-Tools) for a network of one LUT fewer, replaces the windows found and checks the circuit by simulation; on LEKO (4-LUTs) and the EPFL suite (6-LUTs). The review's logic section reports it: most windows are proved optimal already, the gains 0–2% but on adder (7.5%), cavlc and int2float (about 5%); the gap to the EPFL records stays open.
