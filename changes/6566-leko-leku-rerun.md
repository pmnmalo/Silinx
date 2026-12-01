In detail:

- The LEKO/LEKU benchmarks rerun on today's tools (phase 2 of the research line #6091): `scripts/leko-leku.mjs` downloads Cong and Minkovich's circuits at a pinned commit and maps them to 4-LUTs with eight Yosys/ABC flows (plain mapping, area mapping, Yosys's default, a strong script, SAT area recovery, Silinx's SPEED_ABC and DEPTH_ABC2, collapsing), beside the 2005 tools' results. The results, with XST 14.7's, are in the optimality review (#6566).
