# Cross-cutting synthesis

Read side by side, the seven fronts show the same pattern. This section states it and lists the open problems that
recur across stages. The references are those of §§2–8.

## What is known

| Stage | Exact methods: largest instances solved | Benchmark with known optimum | Measured gap of heuristics | Lower bounds at realistic scale |
|---|---|---|---|---|
| HLS scheduling | ILP modulo scheduling proves the optimal II for 179 of 188 loops [@oppermann2019exact]; SDC+SAT on graphs of up to 857 operations [@dai2018sds] | none from production tools | 1–22 % latency when resources bind; Modulo SDC misses the best II on 20 loops | ResMII/RecMII only |
| Logic synthesis and mapping | exact synthesis up to ~5–6 inputs; SAT re-mapping of small windows | LEKO/LEKU (2007, plain 4-LUTs) | mapping 3–22 % above optimum; whole flows ~70× (up to 500×) on LEKU [@cong2007optimality, pp. 2, 8–9] | depth (FlowMap) only; none for area |
| Placement | ILP/SAT on small windows; ILP for I/O placement | PEKO (2003, academic architecture) | 1.43–2.12× wirelength on average on PEKO (2004 tools) [@chang2004optimality, p. 537]; academic timing-driven placers 10–18 % above the optimal delay, a commercial one 8 % [@cong2003timing, p. 1] | relaxations that ignore legality |
| Routing | SAT routability and unroutability proofs on small arrays (1999) [@nam1999satisfiability] | none | PathFinder 2.1–4.6 % above a delay bound on ≤512-block devices (1995) [@mcmurchie1995pathfinder] | none at realistic scale |
| Predictability | — | — | HLS tools' own LUT estimates off by ~90–140 %; learned models 4–10 % | none |
| ML for EDA | — | — | tuned SA beat Circuit Training's proxy cost on 17/17 ICCAD04 and 4/6 modern testcases [@cheng2023assessment, pp. 164–165]; its authors answer that pre-training and full compute are required [@goldie2024addendum, p. E10] | — |
| Equivalence | CEC routine; SEC under retiming + resynthesis PSPACE-complete [@jiang2006retiming] | — | bugs found by fuzzing in commercial P&R and checkers | — |

## Recurring open problems

1. **Benchmarks with known optima on real devices.** Every absolute gap in the table comes from an instance set
   built with a known optimum (PEKO, LEKO/LEKU) or solved exactly (Moovac's loops). All use academic architectures or
   academic flows, the newest dates from 2019, and none was rerun on current tools. No set exists for a commercial
   FPGA with a verifiable bitstream, and none covers FPGA primitives (carry chains, fracturable LUTs, DSPs, block RAM).
2. **The end-to-end gap.** Each study measures one stage against its own model. The largest wins reported in HLS
   come from better delay models and physical coupling, not from better search (§2.4.3), and the predictability
   review shows HLS estimates off by around 100 % against post-route results (§6). Nobody has measured, on any design,
   the distance from the C or RTL source to the best achievable clock period and area on the device.
3. **Lower bounds and certificates.** Outside FlowMap's depth bound and the ResMII/RecMII bound of modulo scheduling,
   no stage reports a certified bound at realistic scale. Lagrangian prices that PathFinder already computes, LP
   relaxations of placement and SAT relaxations of mapping are candidate routes, unexplored for FPGAs.
4. **Exact methods inside heuristics.** Where exact methods help at scale (exact synthesis of windows during
   rewriting, windowed detailed placement, SAT legalisation of routing), they are used locally inside a heuristic
   flow. The same pattern has barely been tried on the critical path of timing-driven placement, or on the hard tail
   of modulo scheduling.
5. **Convergence of the circular flow.** Timing-driven placement, negotiated-congestion routing and HLS–physical
   iteration have no convergence guarantee and no measure of how far their fixed point is from the optimum. Seed
   variance often exceeds reported improvements (§4).
6. **Honest baselines and reproducibility.** The ML front shows claims that could not be confirmed without the
   original data and weights, and baselines that differ between papers. Equal-budget comparisons against tuned
   annealing and commercial tools, on public designs, through the same flow, post-route, are the exception.
7. **Open ground truth.** Most QoR labels and most baselines come from closed vendor tools whose estimators and
   algorithms are undocumented. An open flow with a bit-exact path from source to bitstream lets labels be
   regenerated, audited and versioned.
8. **Proofs for what the optimisers produce.** Aggressive sequential optimisation, HLS and generated RTL are checked
   mostly by simulation. The tools that check them are themselves fallible (unsound commercial checkers, P&R bugs
   found by fuzzing), and there is neither a verified P&R nor a routine equivalence check after the bitstream.

# Position of the Silinx toolchain

Silinx is an FPGA IDE for teaching digital systems with its own open flow: an HLS for C/C++ (scheduling by
chaining against the clock, splitting of states, modulo scheduling, binding of multipliers), Yosys and ABC for
synthesis, nextpnr (HeAP placement and router2) for place-and-route, and its own bitstream generation. Its bitstreams
are byte-identical to Xilinx ISE's on the Spartan-3E, and its results are compared weekly with ISE's and Vivado's. It
also has a formal `verify` tool (equivalence of modules, assertions proved, counterexamples as test benches).

Against the open problems of §9 it has four properties that the literature lacks together:

- **A real device with a verifiable bitstream.** Instances with known optima can be built and checked on the
  Spartan-3E, iCE40, ECP5 and Gowin devices, small enough for exact placement and routing of teaching designs
  (problems 1 and 3).
- **An open flow end to end.** Every stage can be instrumented, rerun and audited from C to bitstream (problems 2
  and 7).
- **An industrial oracle.** ISE and Vivado runs give the commercial baseline on the same designs (problem 6).
- **A corpus with known intent.** The examples (gates to micro80) and the HLS test programs are small, varied and
  documented (problems 1 and 2).

The research line (issue #6091) proposes, in this order: a reference ILP scheduler for the HLS, measured against the
current scheduler; exact placement of the small examples on an iCE40 and a Spartan-3E, giving nextpnr's absolute gap
in wirelength and period; lower bounds reported beside every result, also as a teaching instrument; exact
re-optimisation of critical-path windows; proved equivalence of HLS output with `verify`; and early QoR prediction
with calibrated bounds, labelled with post-route results of the open flow. Rerunning LEKO/LEKU on today's Yosys and
ABC is a cheap first measurement.

# Conclusion

After four decades, the FPGA flow still optimises without knowing how far it is from the optimum. Where the
distance has been measured, it ranges from a few per cent (modulo scheduling on most loops, technology mapping
alone) to factors of two (placement on PEKO) and two orders of magnitude (whole logic-synthesis flows on LEKU). Those
measurements are old, use academic architectures and isolate one stage. The open problems are benchmarks with known
optima on real devices, end-to-end gap measurements, certified lower bounds, and proofs for what the optimisers
produce. A small, open, oracle-checked toolchain is a suitable laboratory for all four.

# Appendix A. Method per front

The following subsections reproduce each front's search log: queries, sources, inclusion and exclusion criteria,
counts, and the papers that could not be read.
