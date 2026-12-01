In detail:

- How far nextpnr's placement is from the best one, measured (the research line #6091): `scripts/exact-place.mjs` places and routes a design with nextpnr-ice40 on the HX1K, re-places it window by window with CP-SAT (OR-Tools, installed by hand, not a dependency; `scripts/exact-place.py`) under a delay model calibrated on nextpnr's routed paths, and has nextpnr route and time the result again. nextpnr is optimal or locally optimal up to about 100 LCs and leaves 1.7–6 % of frequency on larger designs; the results are in the optimality review (#6623).
