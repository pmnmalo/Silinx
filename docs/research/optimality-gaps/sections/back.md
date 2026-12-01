# Cross-cutting synthesis

Read side by side, the seven fronts show the same pattern. This section states it and lists the open problems that
recur across stages. The references are those of §§2–8.

## What is known

| Stage | Exact methods: largest instances solved | Benchmark with known optimum | Measured gap of heuristics | Lower bounds at realistic scale |
|---|---|---|---|---|
| HLS scheduling | ILP modulo scheduling proves the optimal II for 179 of 188 loops [@oppermann2019exact]; SDC+SAT on graphs of up to 857 operations [@dai2018sds] | none from production tools | 1–22 % latency when resources bind; Modulo SDC misses the best II on 20 loops | ResMII/RecMII only |
| Logic synthesis and mapping | exact synthesis up to ~5–6 inputs; SAT re-mapping of small windows | LEKO (known optima) and LEKU (known upper bounds), 2007, plain 4-LUTs; EPFL suite best-known LUT-6 results, still improving, no proven optima [@amaru2015epfl; @lsils2026best] | mapping 3–22 % above optimum on LEKO; whole flows ~70× (up to 500×) a constructed solution on LEKU, a lower bound on their gap [@cong2007optimality, pp. 231, 237–238] | depth (FlowMap) only; none for area |
| Placement | ILP/SAT on small windows; ILP for I/O placement | PEKO (2003, ASIC standard cells); T-PEKO (2003, FPGA, optimum under a simplified delay model) | 1.43–2.12× the optimal wirelength on average on PEKO (2003 tools, among them Cadence QPlace) [@chang2004optimality, p. 537], reduced to roughly 20 % by 2005–06 [@cong2007optimality, p. 231]; academic timing-driven placers 10–18 % above the model's optimal delay [@cong2003timing, p. 472]; Xilinx PAR 8.3 % above constructed upper bounds before routing, 4.1 % after [@cong2003timing, p. 477] | relaxations that ignore legality |
| Routing | SAT routability and unroutability proofs on small arrays (1999) [@nam1999satisfiability] | none | PathFinder 2.1–4.6 % above a congestion-free delay bound on ≤512-block devices (1995) [@mcmurchie1995pathfinder, Tabs. 1–2, p. 116] | congestion-free delay bounds only; none congestion-aware |
| Predictability | — | — | HLS tools' own LUT estimates: RAE 99.6–141.2 % (on average 4.5× and up to 40× the actual count) [@dai2018fast, Table III, p. 131], 88–113 % relative RMSE [@makrani2019pyramid]; learned models: RAE 2.6–6.2 % (XGBoost) [@dai2018fast], MAPE 4–11 % (GNNs) [@wu2022gnnhls; @gao2024hierarchical] | none |
| ML for EDA | — | — | tuned SA beat Circuit Training's proxy cost on 17/17 ICCAD04 and 4/6 modern testcases, while Circuit Training had the better TNS on 4/6 and AutoDMP and a commercial placer the best routed wirelength [@cheng2023assessment, pp. 162, 164–165]; its authors answer that pre-training and full compute are required [@goldie2024addendum, p. E10] | — |
| Equivalence | CEC routine; SEC under retiming + resynthesis PSPACE-complete [@jiang2006retiming] | — | — (no gap measured; fuzzing found bugs in commercial P&R and checkers) | — |

## Recurring open problems

1. **Benchmarks with known optima on real devices.** Every absolute gap in the table comes from an instance set
   built with a known optimum or upper bound (PEKO, T-PEKO, LEKO/LEKU) or solved exactly (Moovac's loops). They are
   synthetic instances, measured with old tools: PEKO is ASIC standard-cell placement, LEKO/LEKU are plain 4-LUT
   networks (run through Quartus 5.0, ISE 7.1i, DAOmap and ABC), T-PEKO's optimum holds under a simplified delay model.
   The newest dates from 2019, and the gaps moved quickly (PEKO's 2× became roughly 20 % within three years
   [@cong2007optimality, p. 231]); none was rerun on current tools. No set was found, in the corpus searched
   (Appendix A), for a commercial FPGA with a verifiable bitstream, nor one covering FPGA primitives (carry chains,
   fracturable LUTs, DSPs, block RAM).
2. **The end-to-end gap.** Each study measures one stage against its own model. The largest wins reported in HLS
   come from better delay models and physical coupling rather than better search, though in unrelated experiments, so
   this is a hypothesis (§2.4.3); the predictability review shows HLS LUT estimates off by around 100 % RAE (on average
   4.5× the actual count) against post-implementation results (§6). No work in the corpus searched (Appendix A) has
   measured, on any design, the distance from the C or RTL source to the best achievable clock period and area.
3. **Lower bounds and certificates.** Outside FlowMap's depth bound, the ResMII/RecMII bound of modulo scheduling and
   PathFinder's congestion-free delay bound (on 1995 devices), no stage reports a certified bound at realistic scale;
   Lee and Wong note that their Lagrangian subproblem gives a lower bound but report none [@lee2002timing, p. 178]. Lagrangian prices that PathFinder already computes, LP
   relaxations of placement and SAT relaxations of mapping are candidate routes, unexplored for FPGAs.
4. **Exact methods inside heuristics.** Where exact methods help at scale (exact synthesis of windows during
   rewriting, windowed detailed placement, SAT legalisation of routing), they are used locally inside a heuristic
   flow. The same pattern has barely been tried on the critical path of timing-driven placement, or on the hard tail
   of modulo scheduling.
5. **Convergence of the circular flow.** Timing-driven placement, negotiated-congestion routing and HLS–physical
   iteration have no convergence guarantee and no measure of how far their fixed point is from the optimum. Perturbing the initial
   conditions of VPR's PathFinder alone moves the critical path by 17–110 % [@rubin2011timing, p. 173], more than
   many reported improvements.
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
  Spartan-3E, iCE40, ECP5 and Gowin devices; whether they are small enough for exact placement and routing of
  teaching designs is a hypothesis to test, since no complete design has yet been placed optimally (§4.2.4)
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
with calibrated bounds, labelled with post-route results of the open flow. The first measurement, LEKO/LEKU rerun on
today's Yosys, ABC and XST (§3, #6566), found the mapping gap unchanged since 2005 (2–3 % at best) and LEKU's
structural gap narrowed by resynthesis scripts but closed only by collapsing.

# Conclusion

After four decades, the FPGA flow still optimises without knowing how far it is from the optimum. Where the
distance has been measured, it ranges from a few per cent (modulo scheduling on most loops, technology mapping
alone) to a factor of two (placement on PEKO in 2003, roughly 20 % three years later) and, against constructed upper
bounds, two orders of magnitude (whole logic-synthesis flows on LEKU, still 150× by rewriting in 2026). Most of those measurements are old, use synthetic
instances (ASIC cells, plain 4-LUTs, a simplified delay model) and isolate one stage. The open problems are benchmarks with known
optima on real devices, end-to-end gap measurements, certified lower bounds, and proofs for what the optimisers
produce. A small, open, oracle-checked toolchain is a suitable laboratory for all four.

# Appendix A. Method per front

The following subsections reproduce each front's search log: queries, sources, inclusion and exclusion criteria,
counts, and the papers that could not be read.
