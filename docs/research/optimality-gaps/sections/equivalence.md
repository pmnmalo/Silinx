# Equivalence and correctness of optimisations: the cost of proving aggressive transformations correct

> Evidence convention. Numbers followed by "(p. N)" or "(Table N, p. N)" were read in the fetched full text
> (copies listed in `equivalence-method.md`). Statements cited without a page are taken from the paper's
> title/abstract or bibliographic record (metadata checked against Crossref). The few numbers that could not be
> read in a primary source are marked **[unverified]**; they are listed at the end of `equivalence-method.md`.

## 1. Problem and complexity

Every optimisation in the other sections of this review (resynthesis, technology mapping, retiming, HLS
scheduling and binding, packing, placement, routing) is useful only if it keeps the design's behaviour. So
synthesis has a second optimality gap beside the gap in quality of results. It is the gap between the
transformations a tool *could* apply and those it can *afford to prove* correct. A transformation that cannot
be checked is either left out or applied with some risk. Fuzzing studies show that this risk is real in
commercial FPGA synthesis, HLS and place and route [@herklotz2020finding; @herklotz2021empirical;
@cosgrove2026finding]. They show the same for the equivalence checkers that are meant to remove it
[@pardalos2024who].

**Combinational equivalence checking (CEC).** Given two combinational circuits with matching inputs and outputs,
decide whether they compute the same function. CEC is co-NP-complete: its complement, finding an input on which
the outputs differ, is SAT. In practice the two circuits share much of their structure, because synthesis tends
to keep it, and that makes CEC tractable. Random simulation finds candidate internal equivalences, SAT proves
them bottom-up, and proven pairs are merged. This is SAT sweeping, or "fraiging"
[@kuehlmann1997equivalence; @goldberg2001using; @kuehlmann2002robust; @mishchenko2005fraigs;
@mishchenko2006cec].

**Sequential equivalence checking (SEC).** Given two sequential circuits, possibly with different state
encodings, decide whether they produce the same output sequences. The notion of equivalence must be fixed
first: from given initial states, after an aligning sequence, or as a safe replacement
[@pixley1992theory; @singhal2001theory]. SEC amounts to reachability on the product machine and is
PSPACE-complete for circuits. For optimisation, the key result is by Jiang and Brayton. Checking equivalence
under retiming alone, or under combinational resynthesis alone, is easy. Once retiming is interleaved with
resynthesis, checking equivalence is in general PSPACE-complete [@jiang2006retiming]. Mishchenko et al. restate
this result as the reason sequential synthesis has been confined to "register sweeping and retiming"
[@mishchenko2008scalable, p. 1]. Jiang and Hung then identify a class of retiming-and-resynthesis
transformations whose equivalence can be proved by induction [@jiang2007inductive]. Liveris et al. propose
complete-k-distinguishability, which checks such equivalences without restricting what synthesis may do
[@liveris2009complete]. So the cheap checking path exists for each transformation alone. It disappears when
the transformations are interleaved, which is exactly what aggressive sequential optimisers do.

Retiming also changes initial states. A register moved forward needs a new initial value, computed from the
old one. A register moved backward may have no equivalent initial state at all
[@leiserson1991retiming; @touati1993computing; @even1996retiming].

**HLS equivalence.** Between an untimed C/C++ program and a cycle-accurate RTL design, equivalence is not even a
single well-posed problem. It needs a refinement relation, memory models and abstractions of loops and
pipelines. For general programs it is undecidable. Research therefore validates individual passes, either per
run (translation validation [@pnueli1998translation; @kundu2008validating; @kundu2010translation;
@karfa2008equivalence]) or once and for all, with a compiler proved correct in a proof assistant
[@herklotz2021formal].

## 2. Taxonomy

The works are classified on two axes. The first is what is compared: combinational, sequential, HLS source
against RTL, or netlist against layout or bitstream. The second is *when* correctness is established: once for
the tool (a verified tool), per run (equivalence checking or translation validation), or never (testing and
fuzzing).

1. **Combinational EC, per run.** BDDs [@bryant1986graph]; cut points and structural hashing
   [@kuehlmann1997equivalence]; SAT and sweeping [@goldberg2001using; @kuehlmann2002robust;
   @mishchenko2005fraigs; @mishchenko2006cec]; ABC's `cec`/`&cec`/`fraig` [@brayton2010abc];
   parallel CEC [@possani2020parallel]. Checkable certificates of the SAT calls: resolution and DRAT
   proofs [@zhang2003validating; @wetzler2014drattrim].
2. **Arithmetic CEC.** Computer algebra, where structural similarity fails [@yu2016formal;
   @ritirc2017column; @kaufmann2019verifying; @kaufmann2020incremental].
3. **Sequential EC, per run.**
   - Induction on signal correspondence [@vaneijk2000sequential; @sheeran2000checking;
     @case2007automated; @mishchenko2008scalable].
   - Speculative reduction [@mony2005exploiting].
   - Transformation-based verification and retiming as a verification step
     [@kuehlmann2001transformation; @baumgartner2006scalable].
   - Retiming-specific SEC [@kahne2005retiming; @jiang2007inductive; @liveris2009complete]; industrial
     SEC systems [@huang2000aquila].
   - General model checking of the miter: BMC [@biere1999symbolic], interpolation
     [@mcmillan2003interpolation], IC3/PDR [@bradley2011sat; @een2011efficient].
   - The optimiser helps the checker: synthesis history recorded for SEC [@mishchenko2008recording].
4. **Verified synthesis tools, proved once.** Logic synthesis verified in Nuprl [@aagaard1993verifying]; a
   verified Verilog compiler in HOL4 [@loow2021lutsig].
5. **HLS correctness.**
   - Translation validation [@kundu2008validating; @kundu2010translation; @karfa2008equivalence;
     @chouksey2019translation; @chouksey2020verification].
   - Commercial system-level-to-RTL EC [@koelbl2009solver].
   - C/RTL co-simulation [@amd2024ug1399].
   - Verified HLS in Coq: Vericert and its extensions [@herklotz2021formal; @pardalos2022resource;
     @herklotz2024hyperblock], building on verified scheduling validators [@tristan2008formal].
6. **Testing the tools, never proved.** Csmith [@yang2011finding]. Fuzzing of FPGA synthesis
   [@herklotz2020finding], HLS [@du2021fuzzing; @herklotz2021empirical], place and route
   [@cosgrove2026finding] and C-to-RTL equivalence checkers [@pardalos2024who]. RTL processor fuzzing
   [@hur2021difuzzrtl].
7. **Open formal tooling.** Yosys [@wolf2013yosys], SymbiYosys [@yosyshq2016sby], EQY [@yosyshq2020eqy],
   with ABC as the back end [@brayton2010abc].
8. **Bitstream level.** Netlist reconstruction from bitstreams [@benz2012bil]; open bitstream documentation
   [@f4pga2019prjxray]; bitstream equivalence checking [@sohanghpurwala2025pvbit].

## 3. Comparison table

| Work | Year | Problem | Method | Scale reported | Result (source location) | Artifacts |
|---|---|---|---|---|---|---|
| Mishchenko et al. [@mishchenko2006cec] | 2006 | CEC | Simulation and SAT sweeping, improved SAT solver | academic and industrial benchmarks, up to 113K AND nodes | 4.62× faster than CSAT on average (p. 6, Table 6) | ABC |
| Possani et al. [@possani2020parallel] | 2020 | CEC | Parallel sweeping | AIGs with more than 20M nodes; a 14M vs 9M-node pair took ABC more than 24 h | up to 63× speedup; 19 h down to 18 min (p. 1) | ABC |
| Jiang & Brayton [@jiang2006retiming] | 2006 | SEC complexity | Reductions | theory | Retiming plus resynthesis: PSPACE-complete in general (cited in [@mishchenko2008scalable, p. 1]) | — |
| Jiang & Hung [@jiang2007inductive] | 2007 | SEC under retiming plus resynthesis | Induction | — | A class of transformations checkable by induction (abstract; full text not obtained) | — |
| Mishchenko et al. [@mishchenko2008scalable] | 2008 | Sequential synthesis that can be verified | Induction finds and merges sequentially equivalent nodes; independent inductive prover | 20 industrial designs up to 26K registers and 53K 6-LUTs | registers −12.9%, area −13.1%, delay −1.4%; verification about 2× slower than synthesis (p. 1) | ABC `scorr`, `dsec` |
| Een et al. [@een2011efficient] | 2011 | Safety model checking | PDR (IC3) | HWMCC'10 | stronger than interpolation on industrial problems (p. 1; Fig. 11, p. 7) | ABC `pdr` |
| Baumgartner et al. [@baumgartner2006scalable] | 2006 | SEC | Transformation-based verification | IBM designs | SEC across arbitrary transformations (title/abstract) | SixthSense (proprietary) |
| Kundu, Lerner, Gupta [@kundu2010translation] | 2010 | HLS | Translation validation | SPARK | each pass validated per run (p. 566) | — |
| Herklotz et al., Vericert [@herklotz2021formal] | 2021 | Verified HLS | Coq, CompCert front end, Verilog semantics | PolyBench/C, 27 of 30 programs | 27× slower than LegUp (2× without division), 1.1× the area (p. 3); 4.5× the cycles (p. 21) | Vericert |
| Pardalos et al. [@pardalos2022resource] | 2022 | Verified HLS | Verified resource sharing of functions | PolyBench/C | 0.8× Vericert's area on average; Bambu still smaller (p. 1, p. 4) | Vericert-Fun |
| Herklotz & Wickerson [@herklotz2024hyperblock] | 2024 | Verified HLS | Verified hyperblock scheduling | PolyBench/C | 2.1× faster than Vericert (p. 1); 3.6× Bambu-default's time and 1.57× Bambu-no-opt's (p. 21); proof 3× larger (p. 18) | Vericert |
| Herklotz & Wickerson, Verismith [@herklotz2020finding] | 2020 | Synthesis bugs | Random Verilog with no undefined values, formal EC, reducer | Yosys, Vivado, XST, Quartus | 11 test cases reported; 7 mis-synthesis (4 Yosys, 3 Vivado), 3 crashes (p. 2) | Verismith |
| Herklotz et al. [@herklotz2021empirical] | 2021 | HLS bugs | Modified Csmith; co-simulation against GCC | LegUp, Vivado HLS, Intel HLS, Bambu | 1191 programs failed in at least one tool; at least 8 unique bugs; all four tools crash or miscompile (p. 1, p. 4) | scripts |
| Cosgrove et al., FuzNet [@cosgrove2026finding] | 2026 | P&R bugs | Random netlists, pre- vs post-P&R EC | Vivado 2024 (57,316 netlists) | about 3.3% failed EC; 2 functional bugs in Vivado's P&R-time logic optimisation, one fixed in Vivado 2025 (pp. 1, 10) | FuzNet |
| Pardalos et al., Equifuzz [@pardalos2024who] | 2024 | Bugs in EC tools | SystemC generator with trivially equivalent RTL | three commercial C-to-RTL equivalence checkers | 7 unsoundness and 5 incompleteness bugs, all confirmed (abstract, p. 1); later counts differ (p. 2: 16 bugs, 9 unsound) | Equifuzz |
| Lööw, Lutsig [@loow2021lutsig] | 2021 | Verified synthesis | HOL4 Verilog compiler to netlists | — | correct-by-construction path: technology-mapped FPGA netlists, verified in HOL4 (p. 1) | Lutsig |
| YosysHQ, EQY [@yosyshq2020eqy] | 2020– | RTL vs netlist EC | Partitioned EC driving Yosys/SBY | open designs | open-source driver (README) | EQY (ISC) |

## 4. What is known

### 4.1 CEC of synthesis output is cheap; size is the only limit

Simulation plus SAT sweeping checks
structurally similar netlists far faster than the transformations that produced them. Mishchenko et al.'s
improved engine is 4.62× faster on average than the earlier CSAT checker on their benchmarks, which go up to
113K AND nodes [@mishchenko2006cec, p. 6, Table 6]. Its authors also report it as orders of
magnitude faster than SIS's traditional flow [@mishchenko2006cec, p. 4]. Size still matters at
industrial scale. Proving a 14M-node design equivalent to its 9M-node synthesised version took ABC more than
24 hours. Parallel CEC reaches up to 63× speedup and brings a 19-hour check down to 18 minutes
[@possani2020parallel, p. 1]. Arithmetic is the structural weak spot: multipliers rebuilt with a different
architecture defeat sweeping, and computer-algebra methods were developed for them [@yu2016formal;
@ritirc2017column; @kaufmann2019verifying; @kaufmann2020incremental]. FPGA designs are far smaller than this.
For them, a CEC of the LUT netlist against the AIG before mapping is a minor cost.

### 4.2 SEC is tractable only when the optimiser stays close to the original

Induction on signal
correspondence works when most registers of one design match registers of the other
[@vaneijk2000sequential; @case2007automated]. Mishchenko et al. turn this into a design rule: synthesise
only by merging sequentially equivalent nodes, so that "state-encoding, scan chains, and test vectors are
essentially preserved" [@mishchenko2008scalable, p. 1]. Their checker then proves the result with
guaranteed completeness. On 20 industrial designs (up to 26K registers and 53K 6-LUTs) the method saves 12.9%
of the registers and 13.1% of the area, with 1.4% less delay. Verification runs about 2× slower than
synthesis [@mishchenko2008scalable, p. 1]. These figures put a price on verifiability: roughly double the
synthesis time, in exchange for leaving retiming-plus-resynthesis interleavings out of the optimisation
space. Other ways to keep sequential checking cheap are recording the synthesis history
[@mishchenko2008recording], treating retiming as a verification transformation in its own right
[@kuehlmann2001transformation; @baumgartner2006scalable], and SEC specialised to retiming
[@kahne2005retiming; @jiang2007inductive; @liveris2009complete]. Recent sequential optimisation under
observability don't-cares still builds on the same SAT-and-induction sweeping [@marakkalage2024scalable,
p. 1].

### 4.3 IC3/PDR improved the typical case, not the worst case

Een et al. found PDR stronger than
interpolation on industrial problems and on the HWMCC'10 benchmarks [@een2011efficient, p. 1; Fig. 11,
p. 7]. It is the engine behind ABC's `pdr`, which SymbiYosys can use. Its runtime is set by the size of the
inductive invariant it must find. After retiming and resynthesis, that invariant has to relate the two state
encodings, so the hard instances described in §1 stay hard.

### 4.4 Retiming verification has its own initial-state problem

A register moved forward needs a new initial
value. A register moved backward may have no equivalent initial state [@touati1993computing;
@even1996retiming]. A checker must therefore state which equivalence it proves (from reset, after alignment,
or safe replacement) before its answer means anything [@pixley1992theory; @singhal2001theory].

### 4.5 The price of a verified HLS tool, measured

Vericert is the first HLS tool proved correct in Coq. On
PolyBench/C its hardware is 27× slower than LegUp's, or 2× slower once the single-cycle division is replaced,
at 1.1× the area [@herklotz2021formal, p. 3]. Its designs take 4.5× as many cycles. The authors attribute
about 2× of that to LLVM's optimisations and another 2× to operation chaining [@herklotz2021formal, p. 21].
Verified resource sharing brings the area down to 0.8× Vericert's [@pardalos2022resource, p. 1].
Verified hyperblock scheduling makes the hardware 2.1× faster [@herklotz2024hyperblock, p. 1]. That still
leaves 3.6× the execution time of Bambu with its default optimisations, but only 1.57× that of Bambu with
optimisations off [@herklotz2024hyperblock, p. 21]. The proof effort grew about 3×, to 16,681 lines of Coq
definitions and 17,426 lines of proofs [@herklotz2024hyperblock, p. 18].

These results quantify two costs. The quality-of-results gap of a verified tool is mostly the optimisations
it has not yet proved. Each one costs proof effort comparable to the tool itself. Commercial flows instead use
co-simulation, which covers only the test bench's vectors [@amd2024ug1399]. Commercial C-to-RTL equivalence
checking exists [@koelbl2009solver], but its own soundness is in question (§4.6).

### 4.6 Every stage of the flow has shipped wrong results, and so have the checkers


- **Synthesis.** Verismith reported 11 test cases: 7 mis-synthesis bugs (4 in Yosys, 3 in Vivado) and
  3 crashes [@herklotz2020finding, p. 2].
- **HLS.** A Csmith-based campaign found 1191 programs that failed in at least one tool. At least 8 of the
  bugs were unique, and all four tools (LegUp, Vivado HLS, Intel HLS, Bambu) could be made to crash or to
  generate wrong code [@herklotz2021empirical, p. 1].
- **Place and route.** FuzNet generated 57,316 netlists for Vivado. About 3.3% of them failed the check of
  equivalence before and after P&R. They exposed two functional bugs in the logic optimisations Vivado runs
  during P&R: CFGLUT5 retargeting and CARRY4 constant propagation. AMD fixed one of them in Vivado 2025
  [@cosgrove2026finding, pp. 1, 10]. The nextpnr developers told the authors that nextpnr does no netlist
  optimisation during P&R [@cosgrove2026finding, p. 6]. Open P&R is therefore less exposed to this class of
  bug.
- **The equivalence checkers.** Equifuzz found unsoundness bugs in three commercial C-to-RTL checkers, cases
  where the checker claimed equivalence wrongly: 7 unsoundness and 5 incompleteness bugs in the abstract
  [@pardalos2024who, p. 1]. The paper's own counts are not consistent: the contributions list says 16 bugs,
  9 of them unsound [@pardalos2024who, p. 2].

A per-run check is therefore only as trustworthy as the checker. Proof-producing checkers address this:
resolution and DRAT certificates can be checked independently [@zhang2003validating;
@wetzler2014drattrim].

### 4.7 Below the netlist, verification is thin

Packing and P&R-time optimisation change logic, as the Vivado
bugs show, and bitstream generation is trusted without checks. Netlist reconstruction from bitstreams
[@benz2012bil] and open bitstream databases [@f4pga2019prjxray] make a check after bitstream generation
possible. Bitstream equivalence checking is now emerging [@sohanghpurwala2025pvbit]. We found no verified P&R
or bitgen for a commercial FPGA. The closest correct-by-construction work stops at the netlist
[@loow2021lutsig].

## 5. Open problems (justified)

1. **Certificates for sequential optimisation.** Retiming interleaved with resynthesis is PSPACE-complete
   to check in general [@jiang2006retiming]. Restricting synthesis buys verifiability at about 2× the
   synthesis time [@mishchenko2008scalable, p. 1]. The open question is which hints a retimer should emit
   (lags, register correspondence, partial invariants) to keep checking polynomial without that restriction.
   We found no FPGA retimer that emits them.
2. **Trusting the checker.** Commercial equivalence checkers have unsoundness bugs [@pardalos2024who].
   Proof-producing CEC and SEC, whose certificates an independent checker validates, are standard for SAT
   [@wetzler2014drattrim]. They are not standard for complete synthesis flows, and the overhead of proof
   logging there has not been measured.
3. **Which optimisations cost most to verify in HLS.** Vericert's gap breaks down by optimisation: LLVM
   optimisations, operation chaining, scheduling, resource sharing [@herklotz2021formal, p. 21;
   @herklotz2024hyperblock, p. 21]. No study in the corpus searched (Appendix A) compares the cost of verifying a tool once against validating
   each run, for pipelining or memory partitioning. Silinx's translation validation of its scheduling (§6) proves the designs it can drive in seconds to
   minutes, but its cost grows with what the scheduler rewrites: a multiplication cut into 18 × 18 ones leaves nothing to
   merge.
4. **P&R and bitstream generation.** Fuzzing found bugs in Vivado's P&R, but Quartus and nextpnr were hard to
   check because of implicit connections [@cosgrove2026finding, pp. 5–6]. There is neither a verified P&R
   nor a routine post-bitstream EC.
5. **Arithmetic after FPGA mapping.** Algebraic methods handle gate-level multipliers, but not LUT, carry-chain
   and DSP mappings, where the polynomial structure is hidden. The same holds earlier, in HLS: the 18 × 18 decomposition of a 32-bit
   multiplication resists the SAT-based validation of §6, which algebraic methods might discharge.
6. **The bug rate that remains.** Fuzzing gives lower bounds only: bugs found, not bugs remaining.

## 6. Where Silinx fits

Silinx's open toolchain (Yosys, place and route based on nextpnr, its own bitgen) already compares its
bitstreams byte for byte against ISE, which serves as a differential oracle. Its `verify` action proves a
module equivalent to a reference module. Within this review's framework, three additions would be cheap:

1. a CEC (ABC `&cec` or EQY) of the mapped netlist against the AIG before mapping, on every build. Its cost
   is small at FPGA sizes (§4.1);
2. SEC only when sequential optimisations are enabled, restricted to signal-correspondence merging so that
   induction completes (§4.2);
3. extraction of the netlist back from the bitstream, which is feasible because Silinx owns its bit
   database, followed by a CEC against the packed netlist. This would turn the ISE comparison into a check
   that also covers devices where ISE is not available. Following FuzNet [@cosgrove2026finding], random
   netlists could exercise it.

**Measured: the HLS's scheduling validated per run (2026, this study, #8002).** Phase 7 of the research line checks
Silinx's HLS by translation validation (§2), on each design rather than once for the tool. The HDL the HLS makes at a
clock, its states chained and split against the period and its wide multiplications cut into 18 × 18 ones, is compared
with the HDL of the same C made at a clock no path exceeds (1 µs): each block one state, often no state at all, the C as
logic. A miter holds the same arguments for both, starts both once, and compares their results when both are done,
whatever their latencies (`scripts/hls-equiv.mjs`). Since each machine runs once and then holds its results, an
unrolling as deep as both latencies plus the start is a proof for every argument, not a bounded check; a first query
shows that both machines are done within it, so that no proof is empty. Yosys writes the miter as an AIG and ABC, linked
into Yosys WASM as for `verify`, unrolls it, merges the equal nodes of the two machines (fraiging: the same operation on
the same held arguments, whatever the cycle each makes it in) and solves the difference. Fraiging is what makes it work:
on a small kernel with three multiplications, Yosys's `sat -tempinduct` (the `verify` engine) and a plain bounded SAT
did not finish in 300 s at 8 bits, while unrolling and merging proves it in 1 s at 4 to 12 bits and 2 s at 16 bits; a
wrong reference (one operator changed) gives a counterexample in 1 s.

On the six classic kernels, the C of the examples and test designs and the 73 designs of the HLS corpus (§7 of the HLS
section), at 10 ns and 5 ns, 120 s a design:

| clock | proved | undecided | not done within the reported latency | no result or protocol to compare | memories, streams, AXI (not driven) |
|---|---|---|---|---|---|
| 10 ns | 9 | 5 | 0 | 23 | 50 |
| 5 ns | 8 | 5 | 1 | 23 | 50 |

No design failed: where the check decides, the scheduled HDL computes what the C does. The proved designs include
diffeq's pipelined loop (51 and 67 cycles unrolled, 110 s), gcd (66 cycles on both sides), a fixed-point square root (65
cycles against its combinational reference) and float and fixed-point arithmetic. The undecided ones are those whose
32-bit multiplications the HLS cuts into 18 × 18 ones while the reference keeps them whole (Horner's rule, the 8-tap FIR,
diffeq's state machine): the two sides then share no node to merge, and proving that the sum of partial products equals
the product is the multiplier-verification problem, hard for SAT. The check found one bug: at 5 ns the fixed-point
square root's reported latency is 125 cycles, but the machine needs 126 for every argument, which co-simulation confirms
(#8007). Two limits remain: designs with memories, streams or AXI ports, which need the miter to model the memory and
the protocol, and the wide multiplications.

## References

See `equivalence.bib`.
