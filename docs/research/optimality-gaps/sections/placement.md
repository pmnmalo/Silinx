# Packing, clustering and placement: how far from optimal?

> Verification convention. A number followed by a page or table reference was read in a fetched copy of the source during this review. Numbers marked **[unverified]** come from secondary sources or abstracts only and must be checked before publication. The list of sources not read in full is in `placement-method.md`.

## 1. Problem and complexity

FPGA physical synthesis after technology mapping has three stages that are usually solved one after the other:

1. **Packing (clustering).** LUTs, flip-flops, carry chains and other primitives are grouped into the device's logic blocks (a Spartan-3E slice or CLB, a 7-series SLICEL/SLICEM, an UltraScale CLB with its 8 LUT6 and 16 FFs). The groups must respect the block's legality rules: shared control sets (clock, clock enable, set/reset), the input-pin limit, carry-chain order and the internal connectivity of the block. The goal is to minimise the number of blocks and the number of nets that cross block boundaries, which are the nets the router must carry.
2. **Placement.** Each block (and each RAM, DSP, I/O and clock primitive) is assigned to a site of the matching type on a discrete, heterogeneous grid. The objective is a proxy of the routing cost (half-perimeter wirelength, HPWL, or a bounding-box cost with a fanout correction) combined with a timing cost (criticality-weighted delays) and, in modern flows, a congestion or routability term.
3. **Routing** then realises the nets on the fixed graph of wires and switches. It is covered in another section; here it matters as the stage that decides whether a placement was good.

**Complexity.** Placement with any of the usual objectives contains the quadratic assignment problem and the minimum linear arrangement problem as special cases, so it is NP-hard, and minimum linear arrangement is hard to approximate within the known techniques [@garey1979computers]. Packing contains bin packing with side constraints and is also NP-hard. FPGA placement adds two features that ASIC placement does not have: the sites are discrete and typed (a DSP can only go on a DSP column), and the wire delay is a step function of the routing resources used (a direct connection, a single, a double, a hex, a long line), not a smooth function of distance. The second point makes the true objective (the critical-path delay after routing) non-convex and only weakly correlated with HPWL for short connections.

**The circular dependency.** The timing cost of placement needs delays, which are only known after routing; routing needs a placement; and the criticality of each connection depends on the delays of all the others. Every production flow breaks the circle with estimates: a delay table indexed by distance (VPR's `delta` lookup [@betz1997vpr; @marquardt2000timing]), net criticalities recomputed every few iterations, and, after placement, physical synthesis that re-places or replicates cells on the routed critical path. None of these iterations is known to converge to a fixed point in general; convergence is empirical.

## 2. Taxonomy

| Family | Principle | Representative works |
|---|---|---|
| Packing, bottom-up | Seed a cluster, absorb the most attractive neighbours | VPack/T-VPack [@marquardt1999using], RPack [@bozorgzadeh2001rpack], AAPack [@luu2011vpr5], VTR 8 packer [@murray2020vtr8] |
| Packing, top-down / partitioning | Min-cut partitioning into block-sized parts | PPack, HDPack, multilevel partitioning |
| Packing, physical (placement-aware) | Pack using a global placement, or re-pack after placement | UTPlaceF's packing [@li2017utplacef], RippleFPGA's packing [@chen2018ripplefpgatcad], elfPlace (packing-free direct placement) [@li2019elfplace] |
| Placement, simulated annealing | Swap/move, cost = WL + timing; adaptive temperature and range | VPR [@betz1997vpr], T-VPlace [@marquardt2000timing], VTR [@rose2012vtr; @murray2020vtr8], nextpnr `sa` [@shah2019nextpnr] |
| Placement, analytical (quadratic) | Minimise squared-WL with anchors that spread cells | SimPL [@kim2010simpl], Kraftwerk2 [@spindler2008kraftwerk2], HeAP [@gort2012heap], RippleFPGA [@pui2016ripplefpga], GPlace [@pattison2016gplace], AMF-Placer [@liang2021amfplacer; @liang2024amfplacer2], nextpnr `heap` |
| Placement, analytical (nonlinear / electrostatic) | Smooth WL (LSE, WA) + density penalty (ePlace field) solved by Nesterov | ePlace [@lu2015eplace], RePlAce [@cheng2019replace], DREAMPlace [@lin2019dreamplace], NTUplace3 [@chen2008ntuplace3] (ASIC); UTPlaceF 2.0 [@li2018utplacef2], elfPlace [@li2019elfplace], DREAMPlaceFPGA [@rajarathnam2022dreamplacefpga], OpenPARF [@wang2023openparf], nextpnr `static` |
| Placement, partitioning | Recursive min-cut with terminal propagation | early FPGA placers; Capo/Dragon in ASIC [@chang2003optimality] |
| Exact / windowed | ILP, SAT, SMT, branch-and-bound on a small window or a small instance | detailed placement by ILP or matching [@pui2016ripplefpga; @li2017utplacef], I/O and clock-region assignment |
| Learning-based | RL for macro placement, congestion predictors, learned move selection | [@mirhoseini2021graph], Learn to Place [@elgammal2020learn], RLPlace [@elgammal2022rlplace], [@szentimrey2020machine] |
| Commercial | Analytical global placement + SA/ILP-like refinement; physical synthesis loops | Vivado [@xilinx2023ug904], Quartus [unverified; no published algorithm read] |

### 2.1 Simulated annealing

VPR's placer [@betz1997vpr] is the reference academic engine since 1997. Its cost is a bounding-box wirelength with a fanout correction `q(n)` and, in T-VPlace [@marquardt2000timing], a timing term weighted by a tradeoff parameter and by connection criticality raised to an exponent. The annealing schedule adapts the temperature to the acceptance rate and shrinks the move range so that about 44% of moves are accepted [unverified exact value]. Annealing has a theoretical guarantee of convergence to a global optimum only with a logarithmic schedule, which no practical placer uses; in practice it is a robust local search whose quality is limited by run time. RLPlace [@elgammal2022rlplace] added directed moves and RL-based move selection to VPR's annealer: on Titan23 it reduces CPU time 2.5x at quality comparable to VTR 8, or improves wirelength by 8% (high CPU budget) to 26% (low budget) at equal CPU time [@elgammal2022rlplace, p. 2532].

### 2.2 Analytical placement

HeAP [@gort2012heap] adapted SimPL-style quadratic placement to heterogeneous FPGAs: the solver alternates a quadratic wirelength minimisation (lower-bound placement) with a legaliser that spreads each resource type separately (upper-bound placement), and anchors link the two; the gap between the two closes as iterations proceed. HeAP's abstract, as quoted by AMF-Placer 2.0 [@liang2024amfplacer2, p.1, Sec. I], reports a 7.4x run-time advantage and 6% better placement quality than VPR 5.0's annealer, and post-routed quality close to Quartus II on Cyclone II (search summary of the original; full text unreachable). nextpnr implements HeAP as its `heap` placer, followed by an annealing refinement in the same framework [@shah2019nextpnr].

The ISPD 2016 and 2017 FPGA placement contests [@yang2016ispd; @yang2017ispd], with the ASIC ISPD 2005/2006 contests [@nam2006ispd] as their model,, on Xilinx UltraScale benchmarks with Vivado as the router and judge, set the modern baselines: UTPlaceF [@li2017utplacef], RippleFPGA [@pui2016ripplefpga; @chen2018ripplefpgatcad], GPlace [@pattison2016gplace] and NTUfplace. UTPlaceF 2.0 [@li2018utplacef2] added clock-region constraints (ISPD 2017). elfPlace [@li2019elfplace] carried the ePlace/RePlAce electrostatic formulation to FPGAs and placed LUTs and FFs directly, without a packing step before global placement.

elfPlace reports routed-wirelength reductions on ISPD 2016 of 13.6% vs UTPlaceF, 11.3% vs RippleFPGA, 8.9% vs GPlace3.0 and 7.1% vs UTPlaceF-DL, with competitive run time [@li2019elfplace, p. 1]. DREAMPlaceFPGA [@rajarathnam2022dreamplacefpga] re-implemented elfPlace in a deep-learning toolkit for GPU execution; on the ISPD 2016 suite elfPlace-CPU's and elfPlace-GPU's routed wirelengths are 0.997 of DREAMPlaceFPGA's (so DREAMPlaceFPGA is 0.3% longer), with global placement 5.35x and overall placement 1.82x faster than 8-thread elfPlace-CPU [@rajarathnam2022dreamplacefpga, p. 6, Table II]. DREAMPlaceFPGA-MP [@rajarathnam2023dreamplacefpgamp] extended it to macros with cascade shapes and region constraints for the MLCAD 2023 contest, reporting overall contest scores 5.3%, 42.6% and 42.8% lower than the top three contestants on the 140 public benchmarks, and 6.32% lower HPWL and 11.1% (CPU) / 19.6% (GPU) lower placement run time than Vivado (p.2, contributions list). OpenPARF [@wang2023openparf] reports on ISPD 2016 routed-wirelength reductions of 12.7% and 0.4% against its two baselines with up to 2.77x placement speedup, and on ISPD 2017 a 12.8% reduction and 2.251x speedup against RippleFPGA (Sec. IV-A, Tables I–II). AMF-Placer [@liang2021amfplacer] targets mixed-size designs (macros, IP black boxes) on a VU095 and reports 20.4–89.3% HPWL improvement and 8.0–84.2% run-time reduction against its own baseline configuration (Sec. IV, Table II); AMF-Placer 2.0 [@liang2024amfplacer2] adds timing and reaches critical-path delays only 2.3% and 0.69% above Vivado 2020.2 and 2021.2 on average, with 7.0% and 11.5% shorter placement run time (abstract, p.1).

### 2.3 Timing-driven placement

Timing enters placement in three ways: net or connection weighting (criticality-based, as in T-VPlace and elfPlace's timing version), path-based or Lagrangian formulations, and post-placement critical-path optimisation. Lagrangian and path-based formulations are surveyed in [@pan2008timing]; for FPGAs, AMF-Placer 2.0 [@liang2024amfplacer2] uses a TNS/WNS-aware quadratic placement driven by a regression timing model whose predicted critical-path delay has 8.59% mean error against Vivado's post-route value (Sec. IV), and nextpnr's `heap` multiplies net weights by `(1+10·crit²)`, and the MLCAD 2023 contest and recent GPU placers integrate a static timing engine into the gradient loop [@rajarathnam2023dreamplacefpgamp]. Physical synthesis (logic duplication [@schabas2003duplication], placement-driven re-mapping [@lin2003placement], retiming during placement [@cong2003multilevel]) is the complement; Vivado's `phys_opt_design` is its commercial form [@xilinx2023ug904].

### 2.4 Exact and windowed methods

Exact methods appear only where the instance is small:

- **Detailed placement windows.** Matching-based and ILP-based reassignment of a few cells inside a window (independent-set matching, chain moves), used by RippleFPGA and UTPlaceF's detailed placers [@pui2016ripplefpga; @li2017utplacef].
- **Legalisation as min-cost flow or dynamic programming**, near-optimal for displacement [@brenner2004almost].
- **I/O and clock-region assignment** as ILP or min-cost flow (UTPlaceF 2.0's clock-region assignment [@li2018utplacef2]).
- **Optimal end-case placers** (branch-and-bound on a few cells) inside min-cut placement [@caldwell1999optimal].
- **SAT formulations** have been used for FPGA detailed routing [@mukherjee2010sat]; a complete exact FPGA placement of a realistic design was not found.

No work has placed a complete realistic FPGA design to proven optimality.

## 3. Comparison table

| Work | Year | Problem | Method | Instance sizes | Baseline | Reported gap / QoR | Artifacts |
|---|---|---|---|---|---|---|---|
| VPR [@betz1997vpr] | 1997 | Pack + place + route | SA, bounding-box cost | MCNC (up to ~9k LUTs) | prior academic placers | reference baseline [unverified numbers] | open (VTR) |
| T-VPlace [@marquardt2000timing] | 2000 | Timing-driven place | SA + criticality | MCNC | VPR WL-only | ~42% critical-path reduction at ~5% WL cost [unverified] | open |
| PEKO [@chang2003optimality] | 2003 | ASIC std-cell place (WL) | constructed instances with known optimum | 10K–2M modules | optimum | Dragon/Capo/mPL/commercial 1.46–2.38x optimal on average, 1.66–2.53x worst; +4–25% per 10x size (p.1, abstract; Tables 3–6) | benchmarks published |
| PEKO TCAD [@chang2004optimality] | 2004 | same, + QPlace | same | same | optimum | 1.43–2.12x optimal on average, 1.59–2.40x worst; +9–17% per 10x size [@chang2004optimality, p. 537] | - |
| T-PEKO [@cong2003timing] | 2003 | FPGA timing-driven place | constructed instances with known optimal delay | - | optimum | academic placers 10–18% above optimal delay on average (single longest path), 23–35% (>5 longest paths); commercial (Virtex) tool 8% (4% after routing) [@cong2003timing, p. 1] | - |
| HeAP [@gort2012heap] | 2012 | Heterogeneous place | quadratic + spreading | Cyclone II designs | VPR 5 SA, Quartus II | 7.4x faster, 6% better than SA (as quoted in [@liang2024amfplacer2] p.1); close to Quartus [unverified] | in nextpnr |
| Titan [@murray2013titan; @murray2015titan] | 2013/15 | Benchmarks | VPR vs Quartus II | Titan23 | Quartus II | VPR ≥2.8x slower, 6.2x memory, 2.2x wire, 1.5x critical path (TRETS abstract via search; host unreachable) [unverified] | open |
| ISPD 2016 contest [@yang2016ispd] | 2016 | UltraScale place | contest | [unverified sizes] | Vivado routed WL | winners within a few % of each other [unverified] | benchmarks |
| ISPD 2017 contest [@yang2017ispd] | 2017 | + clock regions | contest | similar | Vivado | [unverified] | benchmarks |
| RippleFPGA [@pui2016ripplefpga] | 2016 | UltraScale place | quadratic + packing + matching DP | ISPD 2016 | contest | 1st ISPD 2016 [unverified] | binary |
| UTPlaceF [@li2017utplacef] | 2017 | UltraScale place | quadratic + physical packing | ISPD 2016 | contest | [unverified] | binary |
| UTPlaceF 2.0 [@li2018utplacef2] | 2018 | Clock-aware place | nonlinear + clock ILP/flow | ISPD 2017 | contest | 1st ISPD 2017 [unverified] | - |
| GPlace [@pattison2016gplace] | 2016 | UltraScale place | analytical | ISPD 2016 | contest | [unverified] | - |
| elfPlace [@li2019elfplace] | 2019/20 | Place (no pre-pack) | electrostatic, augmented Lagrangian | ISPD 2016 | UTPlaceF, RippleFPGA | 13.6% / 11.3% / 8.9% / 7.1% routed WL better (p. 1) | open |
| DREAMPlaceFPGA [@rajarathnam2022dreamplacefpga] | 2022 | Place on GPU | elfPlace in DL toolkit | ISPD 2016 | elfPlace-CPU | routed WL +0.3% (elfPlace 0.997x); GP 5.35x, overall 1.82x faster than 8-thread elfPlace-CPU (p. 6, Table II) | open |
| DREAMPlaceFPGA-MP [@rajarathnam2023dreamplacefpgamp] | 2023 | Macro place | GPU, cascade legaliser | MLCAD 2023 (140 designs) | Vivado, contest | -6.32% HPWL vs Vivado; scores -5.3/-42.6/-42.8% vs top 3 (p.2) | open |
| OpenPARF [@wang2023openparf] | 2023 | Place + route | GPU nonlinear | ISPD 2016/17 + industrial | elfPlace-like | -12.7%/-0.4% routed WL, ≤2.77x (ISPD16); -12.8%, 2.25x vs RippleFPGA (ISPD17) (Tables I–II) | open |
| nextpnr [@shah2019nextpnr] | 2019– | Place (iCE40/ECP5/Nexus/Himbächel) | `sa`, `heap` (default), `static` | - | - | no published gap (source read, Sec. 5) | open |
| AMF-Placer [@liang2021amfplacer] | 2021 | Mixed-size place | analytical + SA init | VU095, 7 designs | own baseline | HPWL -20.4–89.3%, time -8.0–84.2% (Table II) | open |
| AMF-Placer 2.0 [@liang2024amfplacer2] | 2024 | Timing-driven mixed-size | quadratic, regression timing model | UltraScale designs | Vivado 2020.2/2021.2 | CPD +2.3% / +0.69% vs Vivado (p.1) | open |
| MLCAD 2023 [@bustany2023mlcad] | 2023 | FPGA macro place | contest | 140 public designs | Vivado routing | contest scores | benchmarks |
| VTR 8 [@murray2020vtr8] | 2020 | Full flow | SA + improved packer, router | VTR, Titan | VTR 7 | -15% min channel width, -41% WL, -12% critical path, 5.3x faster, 3.3x less memory (abstract) | open |
| RLPlace [@elgammal2022rlplace] | 2021 | SA move selection | RL agent | VTR, Titan | VTR 8 | 2.5x less CPU at equal QoR; 8–26% WL at equal CPU, Titan23 (p. 2532) | open |
| Circuit Training [@mirhoseini2021graph] | 2021 | ASIC macro place | RL | TPU blocks | human, RePlAce | contested; see [@cheng2023assessment] | open |
| AI placement assessment [@cheng2023assessment] | 2023 | ASIC macro | re-evaluation | public designs | SA, RePlAce, commercial | open re-assessment; outcome [unverified] | open |

## 4. What is known about optimality gaps

**ASIC, with known optima.** The only rigorous measurement of placement suboptimality on realistic sizes is the PEKO family. Chang, Cong and Xie [@chang2003optimality] constructed netlists with a prescribed net-degree distribution matched to real circuits and a provably optimal HPWL; three academic placers and one commercial placer gave wirelengths 1.46–2.38 times the optimum on average and 1.66–2.53 times in the worst cases, with quality deteriorating by a further 4–25% when the size grew tenfold (abstract, Tables 3–6). PEKU relaxed the construction so that some nets are non-local and only an upper bound on the optimum is known. The survey of Cong et al. [@cong2005large] discusses these results and later placers; whether modern placers (NTUplace3, RePlAce) close the PEKO gap was not checked in a read source [unverified], but PEKO instances are known to be unrepresentative (all optimal nets are local), so a small PEKO gap does not imply a small gap on real circuits. The timing analogue, T-PEKO [@cong2003timing], is FPGA-specific: on constructed instances with known optimal delay, the academic timing-driven placers were on average 10–18% above the optimum with one longest path (34–53% in the worst case) and 23–35% above it with more than five (41–48% worst), while the commercial tool targeting Virtex was 8% above it before routing and 4% after [@cong2003timing, p. 1, Sec. 3]. It is the only FPGA measurement against a known optimum that this review found.

**FPGA, no known optima.** Apart from T-PEKO, no FPGA benchmark with a provable wirelength or routed optimum on realistic sizes was found. FPGA gaps are reported **relative to other tools**:
- open vs commercial: Titan [@murray2013titan] measured VPR against Quartus on large designs and found substantial gaps in wirelength, critical path and run time [unverified magnitudes]; VTR 8 narrowed them [@murray2020vtr8];
- academic analytical placers vs each other on ISPD 2016: a spread of 7–14% routed wirelength between the 2016 contest placers and elfPlace/DREAMPlaceFPGA [@li2019elfplace, p. 1; @rajarathnam2022dreamplacefpga, p. 6, Table II];
- academic vs Vivado: 6.32% lower HPWL on MLCAD 2023 [@rajarathnam2023dreamplacefpgamp], and critical paths within 0.69–2.3% of Vivado [@liang2024amfplacer2].

The spread between the best tools is a lower bound on how suboptimal the worse ones are, not an upper bound on how far the best is from optimal. Given PEKO's 46–138% average gaps for the 2003 ASIC placers and the continued 5–15% year-on-year improvements in FPGA placement, a residual gap of tens of percent on HPWL is plausible but **unmeasured**.

**Lower bounds.** Known lower bounds are weak: the sum over nets of the minimum bounding box of a net of that degree on the grid (zero-area relaxation), spectral and quadratic-programming relaxations, and the lower-bound placement of HeAP/SimPL itself (an unconstrained quadratic optimum, which ignores overlap and is far below any legal placement). For delay, the logic depth times the minimum per-level delay gives a bound that is typically far from achieved. Bounds tight enough to certify a heuristic within a few percent exist only for small windows.

**Packing.** Packing gaps are measured only through their downstream effect (routed wirelength and channel width in VPR). Placement-aware re-packing reduces routed wirelength by several percent [unverified], which shows that conventional packing before placement leaves measurable QoR on the table; elfPlace's direct LUT/FF placement is the strongest evidence.

**Convergence of the placement–timing–routing loop.** The loop's behaviour is studied empirically: criticality updates every few annealing temperatures (T-VPlace), timing weights rescaled between analytical iterations, and post-route re-placement in Vivado's physical optimisation [@xilinx2023ug904]. Oscillation (nets alternately critical and non-critical) is damped by criticality exponents and history weights. There is no published proof that these iterations converge, nor a measured bound on the distance between the fixed point and the optimal timing. T-PEKO [@cong2003timing] also measured stability, with the gap growing as more paths are near-critical. Pan, Halpin and Ren's survey [@pan2008timing] classifies timing-driven placement into net-based (net weighting, net constraints) and path-based (mathematical programming) approaches and notes that shortening critical nets can make other paths critical (Sec. 1), which is exactly the oscillation the loop must damp.

**Variance.** SA results depend on the seed; VPR's critical path varies by a few percent between seeds [unverified], which is the same order as the claimed improvements of many papers, so single-seed comparisons are weak evidence.

## 5. nextpnr's placers (read from the source, `master`, 2026-11-28)

nextpnr [@shah2019nextpnr] selects a placer with `--placer`; the choice is declared per architecture (`defaultPlacer`, `availablePlacers` in each `arch.cc`). iCE40, ECP5, Nexus and Himbächel (the generic "viaduct-like" back end used for Gowin and newer families) offer `sa`, `heap` and `static`, with `heap` as the default; MachXO2 and the generic architecture offer `sa` and `heap` (`ice40/arch.cc` l.1349–1351, `ecp5/arch.cc` l.1347–1349, `himbaechel/arch.cc` l.412–414, `nexus/arch.cc` l.1254–1256, `machxo2/arch.cc` l.871–873, `generic/arch.cc` l.752–754).

- **`sa`** (`common/place/placer1.cc`): a "simulated annealing implementation based on arachne-pnr" (header comment), with a bounding-box wirelength and a timing cost; command-line options expose the start temperature and the constraint weight (`common/kernel/command.cc` l.352–353).
- **`heap`** (`common/place/placer_heap.cc`, 2,215 lines): cites HeAP [@gort2012heap] and SimPL [@kim2010simpl] in its header. The header lists the departures from HeAP: it places BELs rather than CLBs, so a strict legalisation pass follows HeAP's coarse "spreading"; and it is made timing-driven by multiplying the bound-to-bound net-model weights by `(1 + 10·crit²)`. Defaults exposed on the command line: alpha 0.1, maximum density (beta) 0.9, criticality exponent 2, timing weight 10, and control-set awareness (`command.cc` l.374–384). After `heap`, the architectures run SA refinement (`placer1`) and a parallel detailed refinement (`parallel_refine.cc`).
- **`static`** (`common/place/placer_static.cc`, 1,814 lines): an electrostatic placer in the ePlace [@lu2015eplace] / elfPlace [@li2019elfplace] family: density bins, an FFT-based solution of the potential (`density_fft`, `electro_phi`, `electro_fx/fy`, l.67–72) and a Nesterov step (`nesterov_a`, l.1029); its comment at l.350 notes that holes in the BEL grid (Xilinx INT/NULL tiles) make the FFT less accurate.

No published evaluation of the three against each other, against vendor placement on the same device, or against an optimum was found. For Silinx, whose placement runs through a nextpnr fork on Spartan-3E/6 and whose bitstreams are checked byte-for-byte against ISE, ISE's placement is the practical baseline, not an optimum.

## 6. Open problems justified by the table

1. **An FPGA PEKO.** Every FPGA row reports a relative gap. A generator of heterogeneous, packed-architecture instances with a provable optimum (or a tight bound) for HPWL and for routed wirelength on a real architecture graph would allow an absolute gap to be measured.
2. **Tight lower bounds for routed wirelength and delay.** The only bounds are relaxations that ignore legality; certifying a placer within 10% on a real design is impossible today.
3. **Convergence of timing-driven placement.** Conditions under which the criticality-update loop converges, and how far its fixed point is from timing-optimal, are not known.
4. **Packing's share of the gap.** Few works isolate how much QoR is lost to packing before placement; elfPlace-style direct placement suggests it is non-trivial.
5. **Statistical rigour.** Many reported 1–5% improvements are within seed variance; multi-seed reporting with confidence intervals is rare.
6. **Small devices.** Contests target UltraScale-sized designs; there is no study of optimality on small, older devices (Spartan-3E, iCE40), where exact windowed or even full ILP placement of small teaching designs could be feasible and would give the first measured absolute gaps on real FPGA instances.
7. **Learning-based placers** lack independent reproduction for FPGAs; the ASIC controversy [@cheng2023assessment] shows that evaluation against strong annealing baselines is essential.
