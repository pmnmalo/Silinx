# Logic synthesis and technology mapping: how far from optimal?

> **How to read the sources.** Every figure cites its source with a page (p.) or table, taken from the full text fetched in this session (author copies, arXiv, open-access proceedings; see `logic-method.md`). Three kinds of source are marked differently:
> - **(abstract)**: only the abstract or an index record could be read.
> - **(as cited in X)**: a claim known only through another paper that cites it.
> - **[unverified]**: still to be checked against a source. No figure in this section carries this tag any more; tags stay only on bibliographic details named in the method file.
>
> Page numbers are PDF pages of the fetched copy. For journal papers read from an author copy, that copy's pages are given.

## 1. Problem and complexity

FPGA logic synthesis turns an elaborated Boolean network into a network of K-input look-up tables (K-LUTs) plus hard primitives. It has two coupled stages:

1. **Technology-independent multilevel optimisation.** This rewrites a subject graph, today almost always an And-Inverter Graph (AIG), using rewriting, refactoring, balancing, resubstitution and don't-care-based resynthesis [@mishchenko2006dag; @brayton2010abc].
2. **Technology mapping.** This covers the subject graph with K-feasible cuts, each implemented by one LUT. It minimises depth, LUT count, or a trade-off between them.

The complexity of the parts is well established:

- **Depth-optimal mapping of a fixed subject graph is polynomial.** FlowMap computes it by network flow, "in polynomial time" (p. 48) [@cong1992flowmap]. Calvino et al. restate the result: depth-optimal mapping "for a fixed subject graph is feasible in polynomial time" (p. 1) [@calvino2025enhancing].
- **Area-optimal mapping is NP-hard** [@farrahi1994complexity] (as cited in [@calvino2025enhancing] p. 1 and [@mishchenko2006improvements] p. 7, where area-optimal mapping of DAGs is "NP-hard [12]"). Cong and Minkovich likewise recall that "both logic-optimization and technology-mapping problems are NP-hard" when area is the objective (p. 231) [@cong2007optimality].
- **Minimum circuit size in general** (the Minimum Circuit Size Problem) is a classical problem of unknown complexity [@kabanets2000circuit]. The flow-level problem is Σ₂ᵖ-hard, as the OpenABC-D paper's introduction notes (p. 1) [@chowdhury2021openabcd].
- **Exact delay synthesis is intractable too.** With given input arrival times, it "relates to computing the communication complexity of a Boolean function, which is an intractable problem" (p. 1) [@amaru2017enabling].

Every mapping optimum is relative to the subject graph's structure, a dependence called *structural bias*. Different AIGs of the same function give different "optimal" mappings. Choice nodes and lossless synthesis reduce the bias without removing it [@chatterjee2006reducing; @mishchenko2006improvements].

The gap of an end-to-end flow on real designs therefore cannot be computed directly. The literature estimates it in four ways:

- **(a) Constructed circuits with known optima or known upper bounds.** The LEKO (known optima) and LEKU (known upper bounds) suites [@cong2007optimality].
- **(b) Exact re-solving of small windows.** SAT-based re-mapping [@ling2005optimality; @schmitt2018sat], and SAT/QBF exact resynthesis of subcircuits [@reichl2023circuit; @reichl2024eslim].
- **(c) Exhaustive enumeration over small function spaces.** All 4-input functions, for delay [@amaru2017enabling].
- **(d) Best-known results that keep improving.** The EPFL suite's records [@amaru2015epfl; @lsils2026best].

## 2. Taxonomy

### 2.1 Exact methods

- **SAT-based exact synthesis.** Exact synthesis fixes a gate count *r*, encodes "is there an *r*-gate chain computing *f*?" as SAT, and increases *r* until the instance is satisfiable.
  - Haaswijk et al. add DAG-topology families. These cut runtime by up to 63.43% and timeouts by up to 61% (p. 1) [@haaswijk2018sat].
  - The TCAD'20 version compares encodings. The best SSV encoding is "30% and 47% faster" than alternatives (p. 7). Parallel implementations reach "up to 9.5 and 68× faster than the single-thread baseline" (p. 12). The implementation is open source as *percy* [@haaswijk2020sat].
- **NPN databases.** ABC's DAG-aware rewriting precomputes good AIG subgraphs for the "222 NPN classes" of 4-input functions (p. 2) [@mishchenko2006dag].
  - Exact delay databases cover "all Boolean functions up to 5 variables and all possible arrival time patterns" (p. 1) [@amaru2017enabling].
  - On-the-fly exact rewriting replaces fixed databases with cached exact synthesis [@riener2019onthefly]. Exact DAG-aware rewriting combines disjoint-support decomposition with SAT exact synthesis and reports a "node reduction of 5.19%" (p. 5) [@riener2020exact].
- **Exact subcircuit resynthesis with don't-cares.**
  - Reichl, Slivovsky and Szeider encode the resynthesis of multi-output subcircuits under don't-cares first in QBF (AAAI'23; Table 2, p. 6, reports average gate reductions per size group) [@reichl2023circuit], then purely in SAT (eSLIM) [@reichl2024eslim].
  - eSLIM's window partitioning "enables the application of exact synthesis to some of the largest circuits in the EPFL suite, leading to improvements over the current best implementation for several instances" (p. 1). It placed second in the IWLS 2023 contest (p. 1).
- **Exact and SAT-based LUT mapping.**
  - Ling, Singh and Brown re-map small subcircuits by SAT (p. 427) [@ling2005optimality].
  - Safarpour et al. make SAT-based Boolean matching efficient [@safarpour2006efficient] (metadata only).
  - Schmitt et al. use SAT for area recovery after a structural mapper (`&satlut`). They report an average area reduction of 3.5% (p. 4) and "additional average area reduction of 3-4%" over the best results at the time (p. 1) [@schmitt2018sat].
- **Exact two-level minimisation.** Quine–McCluskey and Espresso-exact remain the exact core reused inside multilevel tools [@brayton1984logic].

### 2.2 Heuristic methods

- **AIG rewriting and balancing.** DAG-aware rewriting alternates rewriting, which reduces area, with algebraic balancing, which reduces delay. It is "several orders of magnitude faster than SIS and MVSIS while offering comparable or better quality" (p. 1) [@mishchenko2006dag].
  - In ABC's `resyn2`, a second rewriting pass still gains "18% of the first pass". Zero-cost replacements raise the first pass's node reduction from 12% to 14% (p. 3) [@mishchenko2006dag].
  - Parallel and GPU-friendly variants exist [@possani2018unlocking; @lin2022novelrewrite].
  - Window rewriting with reconvergence-driven windows beats `drw` repeated to convergence "by 3.25%" in a single iteration (p. 1, p. 7) [@riener2022boolean].
  - Orchestration picks, per node, the transform that helps most [@li2024dag].
- **Don't-cares and resubstitution.**
  - Complete don't-cares (CDCs), computed by SAT, replace CODCs and contain "20% more" don't-cares (p. 5) [@mishchenko2005satdc].
  - Windowed SAT and interpolation resynthesis (`mfs`) applied to 6-LUT networks reduces LUT count and depth by 45.0% and 12.2% on 20 academic benchmarks, and by 11.8% and 16.5% on 14 industrial ones (p. 1) [@mishchenko2009scalable].
  - Simulation-guided resubstitution improves size "by up to 74%" over a state-of-the-art resubstitution engine, and 40.96% on average with the same window size (p. 1, p. 7, Table 2) [@lee2020simulation].
  - LUT-network resubstitution "improv[es] 11 out of 23 best-known results in the EPFL synthesis competition" and gives "a 3.46% area reduction compared to the state-of-the-art" (p. 1) [@costamagna2025area].
  - FRAIGs unify SAT sweeping with synthesis [@mishchenko2005fraigs].
- **Depth-optimal mapping with area recovery.** This is the FlowMap lineage [@cong1992flowmap]: CutMap [@cong1995cutmap], cut ranking and pruning [@cong1999cutenum], DAOmap [@chen2004daomap] and the area heuristics of Manohararajah et al. [@manohararajah2006heuristics].
  - Cong and Minkovich report that DAOmap is depth-optimal like FlowMap "but uses 29% less LUTs on average", and the ABC mapper "uses 7% less LUTs than DAOmap on average" (p. 236) [@cong2007optimality].
- **Cut-enumeration mapping (ABC `if`).**
  - Mishchenko et al.'s area recovery gives mappings "on average 6% smaller than the previous best work [DAOmap]" at optimal depth (p. 1, p. 12).
  - Structural choices reduce delay by 6% and area by 12%. Five iterations with choices give 10% and 19% (p. 1) [@mishchenko2006improvements].
  - Reducing structural bias with choices: the best configuration gives a 32% delay improvement over baseline (p. 7) [@chatterjee2006reducing].
- **Priority cuts.** Keeping only a few cuts per node makes mapping linear in memory and runtime. A 6-LUT mapping of a 1M-node AIG takes "150Mb of RAM and 1 minute" (p. 1). Depth is optimal "for 95% of industrial benchmarks" (p. 4). Sequential mapping (with retiming) improves depth by 18–22% at a 3–5% LUT penalty (p. 1) [@mishchenko2007priority].
- **Routability-aware mapping.** WireMap reduces edges by 9.3% on average at equal depth and LUT count, with 8.5% less wirelength, 6.0% narrower channels and 2.3% less critical-path delay (p. 1) [@jang2009wiremap].
- **Structure and decomposition-aware delay mapping.**
  - Mapping into LUT structures improves area and delay by 7.4% and 11.3%, and delay by up to 40% at some area cost (p. 1, p. 4) [@ray2012mapping].
  - Boolean-decomposition-aware mapping improves delay by 12.39% with a 2.20% area reduction. A second configuration reduces delay, area and edges by 6.22%, 3.82% and 3.09% (p. 1–2) [@calvino2025enhancing].
- **E-graphs at the RTL level.** ROVER represents a datapath's equivalent implementations in an e-graph built by verified rewrite rules and extracts the cheapest by ILP, which is optimal only over the rewrites explored; it reports up to 63% less circuit area on Intel-provided and open-source benchmarks and emits an equivalence certificate *[abstract]* [@coward2024rover].

### 2.3 Recipe and sequence selection

Choosing which transforms to apply, and in what order, is itself an optimisation problem. Fixed expert scripts (`resyn2`, `dch; if; mfs`) are the baseline [@brayton2010abc].

- **Non-ML exploration.** Bandit-based flow tuning [@neto2023flowtune] reports area reductions of "∼30% on average" on five VTR designs (p. 10). DAG-aware orchestration chooses the transform per node rather than per pass [@li2024dag].
- **Learned exploration** (summarised here; detailed in the ML section).
  - Yu et al. train a CNN to classify flows [@yu2018developing].
  - Haaswijk et al. apply deep learning to optimisation algorithms [@haaswijk2018deep].
  - DRiLLS trains an A2C agent over seven ABC primitives. It "improves QoRs by an average of 13%" on EPFL, compared against EPFL best results, expert scripts and a greedy search (p. 1, p. 4) [@hosny2020drills].
  - Zhu et al. combine RL with graph convolutions [@zhu2020exploring].
  - BOiLS applies Bayesian optimisation and measures improvement relative to `resyn2` (p. 5). It reaches 97.5% of its final QoR values "after only 200 sequence trials" (p. 1) [@grosnit2022boils].
  - LSOracle partitions designs by an AI classifier [@neto2019lsoracle].
  - OpenABC-D supplies "870,000 data samples" from 29 designs (p. 2) [@chowdhury2021openabcd].
- **Open-source integration.** Yosys hands combinational logic to ABC for LUT mapping [@yosyshq2026yosys]. The quality of an open FPGA flow is therefore that of the ABC script it runs.

## 3. Comparison table

*Gap* is the distance to a proven optimum, a known upper bound or a best-known result. *QoR* is an improvement over a baseline and is not an optimality gap. Locations are pages of the fetched copy.

| Work | Year | Problem | Method | Instances | Baseline | Reported gap / QoR (location) | Artifacts |
|---|---|---|---|---|---|---|---|
| FlowMap [@cong1992flowmap] | 1992/94 | depth-opt. K-LUT map | max-flow labelling | MCNC | – | depth-optimal in polynomial time (p. 48) | – |
| Farrahi & Sarrafzadeh [@farrahi1994complexity] | 1994 | area-opt. LUT map | complexity | – | – | NP-hard (as cited in [@calvino2025enhancing] p.1) | – |
| DAOmap [@chen2004daomap] | 2004 | depth-opt. + area | cut enum. | MCNC | FlowMap | 29% fewer LUTs than FlowMap (as cited in [@cong2007optimality] p. 236); 16.02% less area than CutMap, 24.2× faster (p. 752) | – |
| Ling, Singh & Brown [@ling2005optimality] | 2005 | area gap of mappers | SAT re-mapping of cones ≤10 inputs | MCNC/ITC | ZMap | 4% fewer LUTs in total after ZMap, at most >9% (s38584.1) (Table 1, p. 431); up to 67% on small building blocks (abstract p. 427; Table 2); "could not be easily improved" in general (as read by [@cong2007optimality] p. 231) | – |
| Chatterjee et al. [@chatterjee2006reducing] | 2005/06 | structural bias | choices / supergates | MCNC | own baseline | −32% delay (p.7) | ABC |
| Mishchenko et al. [@mishchenko2006improvements] | 2006/07 | depth + area map | cuts, area flow, exact area, choices | MCNC | DAOmap | −6% area at opt. depth (p.1, p.12); choices −6% delay, −12% area; ×5: −10%, −19% (p.1, TCAD'07); FPGA'06 version: −7% area, choices −7% delay, −14% area vs DAOmap (p. 1) | ABC `if` |
| DAG-aware rewriting [@mishchenko2006dag] | 2006 | AIG size | NPN-4 (222 classes) rewriting | MCNC, industrial | SIS, MVSIS | comparable or better QoR, orders of magnitude faster (p.1) | ABC |
| Cong & Minkovich [@cong2007optimality] | 2007 | end-to-end gap | LEKO known-optimal, LEKU known-upper-bound construction | LEKO, LEKU | DAOmap, ABC, Quartus, ISE | LEKO: 3% (Quartus) to 22% (DAOmap), avg 15% (Table III, pp. 236–237); LEKU: ~70× avg, up to 500× (pp. 231, 238), a ratio to a constructed solution (a known upper bound), hence a lower bound on the gap | suites public |
| Priority cuts [@mishchenko2007priority] | 2007 | scalable mapping | C cuts/node | industrial | full enumeration | depth optimal for 95% of designs (p.4); sequential −18–22% depth, +3–5% LUTs (p.1) | ABC |
| WireMap [@jang2009wiremap] | 2009 | routability | edge flow | ISCAS/MCNC/ITC + 20 industrial | ABC `if` | −9.3% edges, −8.5% WL, −2.3% delay (p.1) | ABC |
| Fišer & Schmidt [@fiser2009leku] | 2009 | LEKU revisited | collapse, re-decompose | LEKU | [@cong2007optimality] | "a way to obtain reasonable results was discovered" (p.1) | – |
| `mfs` [@mishchenko2009scalable] | 2009 | resubstitution | SAT DCs + interpolation | 20 acad., 14 industrial | high-effort synthesis | −45.0% / −11.8% LUTs (p.1) | ABC |
| Ray et al. [@ray2012mapping] | 2012 | LUT structures | structure mapping | – | ABC | −7.4% area, −11.3% delay (p.1, p.4) | ABC |
| Amarù et al. [@amaru2017enabling] | 2017 | exact delay | databases ≤5 vars | all 65,536 4-var functions | heuristics | heuristics miss min. delay in >40% of cases, up to 3 units (p.1) | – |
| Schmitt et al. [@schmitt2018sat] | 2018 | area recovery | SAT | EPFL/industrial | best mapping | −3.5% avg area (p.4) | ABC `&satlut` |
| Haaswijk et al. [@haaswijk2018sat; @haaswijk2020sat] | 2018/20 | exact synthesis | SAT + topology families | NPN classes | prior encodings | −63.43% runtime (Fence vs SSV, PDSD8, TCAD'20 p.11); up to 68× parallel speed-up (p.12) | percy |
| Riener et al. [@riener2020exact] | 2020 | exact DAG rewriting | DSD + SAT + caching | EPFL | – | −5.19% nodes (p.5) | mockturtle |
| Lee et al. [@lee2020simulation] | 2020 | resubstitution | simulation-guided | EPFL | SOTA resub | up to 74%, avg 40.96% (p.1, p.7) | ABC |
| DRiLLS [@hosny2020drills] | 2020 | recipe search | A2C RL | EPFL | expert, greedy | +13% avg QoR (p.1) | open |
| Riener et al. [@riener2022boolean] | 2022 | resynthesis | reconvergent windows | EPFL | `drw` to convergence | −3.25% (p.1) | mockturtle |
| BOiLS [@grosnit2022boils] | 2022 | recipe search | Bayesian opt. | EPFL | `resyn2`, RL, GA | 97.5% of final QoR in 200 trials (p.1) | open |
| FlowTune [@neto2023flowtune] | 2023 | recipe search | MAB | VTR, EPFL | default flows | ~30% area on 5 designs (p.10) | open |
| Reichl et al. [@reichl2023circuit; @reichl2024eslim] | 2023/24 | subcircuit resynthesis | QBF → SAT exact synthesis | IWLS'23, EPFL | best-known | new best-known results on several EPFL circuits (p.1) | eSLIM |
| Calvino et al. [@calvino2025enhancing] | 2025 | delay LUT map | Boolean decomposition | EPFL | `if` | −12.39% delay, −2.20% area (p.1) | ABC |
| Costamagna et al. [@costamagna2025area] | 2025 | LUT resub | area-oriented resub | EPFL | `mfs` | 11/23 best-known improved; −3.46% area (p.1) | ABC |
| EPFL records [@lsils2026best] | 2015–26 | best-known LUT-6 | community | 23 circuits | `if -K 6` on originals | e.g. multiplier 5913→4282 LUTs; memory ctrl 12096→1669 | public |

## 4. What is known about optimality gaps

**On a given structure, the mapper is near optimal.** On LEKO, where logic optimisation is not needed, tools land 3% (Quartus) to 22% (DAOmap) above optimum, 15% on average (Table III, pp. 236–237) [@cong2007optimality]. Two later results bound the remaining local slack:

- SAT-based area recovery on top of ABC's mapper finds only about 3.5% more area (p. 4) [@schmitt2018sat].
- Exact delay databases show that heuristic delay synthesis misses the minimum for more than 40% of 4-input functions, but by at most 3 delay units (p. 1) [@amaru2017enabling].

The earliest SAT re-mapping study found 4% fewer LUTs in total on MCNC and ITC'99 circuits mapped by ZMap, at most more than 9% (s38584.1), and up to 67% (26% on average) on small hand-written building blocks (Tables 1 and 2, p. 431) [@ling2005optimality]. Cong and Minkovich read the same work as suggesting mappers "could not be easily improved", because the search was limited to cones of up to ten inputs (p. 231) [@cong2007optimality]. Mapping gaps of a few percent to roughly 20% are thus the established range.

**The structural gap dominates.** On LEKU, which hides an optimal structure behind collapsing and re-decomposition, the best academic and industrial flows were "around 70 times larger in terms of area on average and, in some cases, as much as 500 times larger" (p. 231) [@cong2007optimality]. LEKU stands for LUT Examples with Known Upper bounds: the ratios are to a constructed solution, not to a proven optimum, so they are lower bounds on the gap. The flows were Quartus 5.0 (Stratix), Xilinx ISE 7.1i, DAOmap and ABC (p. 236).

Fišer and Schmidt recovered reasonable results by deliberately abandoning the given structure (p. 1) [@fiser2009leku]. The gap is therefore real but representation-dependent: local rewriting does not rediscover a global structure, while collapsing (feasible only for small supports) can.

Choices and lossless synthesis are the industrial answer. They are worth 12–19% area in ABC (p. 1) [@mishchenko2006improvements].

**Best-known results keep dropping.** The EPFL suite publishes its original, deliberately unoptimised netlists alongside the best-known LUT-6 results [@amaru2015epfl; @lsils2026best]. Comparing the two (original `if -K 6` mapping → best-known):

| Circuit | Original LUTs | Best-known LUTs | Reduction |
|---|---|---|---|
| Multiplier | 5,913 | 4,282 | −28% |
| Divisor | 9,311 | 3,082 | −67% |
| Square | 3,985 | 2,894 | −27% |
| Memory controller | 12,096 | 1,669 | −86% |

Most 2026 size records are now held by SAT-based exact synthesis of subcircuits [@lsils2026best; @reichl2024eslim]. Newer heuristic engines still improve records too: resubstitution improved 11 of 23 (p. 1) [@costamagna2025area], and exact delay synthesis improved 9 of 10 arithmetic delay records (p. 1) [@amaru2017enabling].

These deltas are not optimality gaps, since the originals are unoptimised. Records still falling after a decade of competition, however, show that even best-known results are not known to be optimal. No lower bound is published for any EPFL circuit.

**Rerun on today's tools (2026, this study, #6566).** LEKO and LEKU were rerun on YoWASP Yosys 0.71 with its ABC, and on Xilinx XST 14.7 (area mode, xc3s1600e), with the circuits at the authors' public commit (`scripts/leko-leku.mjs`). LUT4 counts, ratio to the optimum (LEKO) or the upper bound (LEKU):

| Circuit | Bound | Best 2005 | ABC `if -K 4` | Yosys `abc -lut 4` | ABC `&satlut` | Silinx DEPTH_ABC2 | ABC `collapse` | XST 14.7 |
|---|---|---|---|---|---|---|---|---|
| LEKO(G25) | 70 | 72 (1.03) | 81 (1.16) | 86 (1.23) | **72 (1.03)** | 84 (1.20) | – | 84 (1.20) |
| LEKO(G125) | 525 | 561 (1.07) | 609 (1.16) | 646 (1.23) | **539 (1.03)** | 643 (1.22) | failed | 606 (1.15) |
| LEKO(G625) | 3500 | 3737 (1.07) | 4080 (1.17) | 4290 (1.23) | **3615 (1.03)** | 4287 (1.22) | – | 3949 (1.13) |
| LEKO(G36) | 120 | 121 (1.01) | 143 (1.19) | 127 (1.06) | 137 (1.14) | 130 (1.08) | failed | **122 (1.02)** |
| LEKO(G216) | 1080 | 1078 (1.00) | 1329 (1.23) | 1212 (1.12) | 1236 (1.14) | 1225 (1.13) | failed | **1114 (1.03)** |
| LEKO(G1296) | 8640 | 8626 (1.00) | 10886 (1.26) | 10025 (1.16) | 9977 (1.15) | 9823 (1.14) | failed | **8942 (1.03)** |
| LEKU-CB | 70 | 191 (2.7) | 336 (4.8) | 103 (1.47) | 335 (4.8) | **86 (1.23)** | 98 (1.40) | 273 (3.9) |
| LEKU-CD' | 70 | 5005 (72) | 62870 (898) | 14838 (212) | – | 10659 (152) | **324 (4.6)** | failed |

"Best 2005" is the best of DAOmap, ABC, Quartus 5.0 and ISE 7.1i (Tables 1–2 of the project page). LEKU-CD' is LEKU-CD split per output into 25 parts, its LUTs their sum; LEKU-CD whole (43 MB of BLIF) fails in every flow of Yosys WASM. XST 14.7 stops in the HDL analysis of LEKU-CD''s first part (31 MB of Verilog, written from the BLIF by Yosys); ISE 7.1i's 9717 LUTs in 2005 came from the authors' own split, not reproduced here.

Three findings follow. First, the mapping gap has not closed in twenty years: on LEKO today's best flow is still 2–3% above the optimum, and which flow is best depends on the circuit (SAT area recovery on the G5 family, XST on the G6 family), as in 2005. Second, the structural gap has narrowed for ABC's resynthesis scripts but not for plain mapping: on LEKU-CB Silinx's DEPTH_ABC2 script is 1.23× the bound against 2.7× in 2005, while XST barely changed (280 → 273). Third, on LEKU-CD' collapsing to BDDs, as Fišer and Schmidt proposed [@fiser2009leku], is 16 to 46 times better than every rewriting flow (4.6× the bound against 152–212×): local rewriting still does not rediscover a global structure.

**Collapse or rewrite, chosen per cone (2026, this study, #6624).** Collapsing wins on LEKU-CD' and loses on LEKO, so the choice was tried per output cone (`scripts/collapse-cone.mjs`). Both flows end with ABC's `&dch -f; &if -a; &satlut; mfs2`: rewriting starts with `resyn2`-like steps, collapsing with `collapse`. Each cone is mapped alone by both flows and the cones are ranked by what collapsing saves them. Then the circuit is mapped as two groups (the first cones of the ranking collapsed together, the others rewritten together) for a quarter, half, three quarters and all of the cones that collapsing helps. Mapping a group together keeps the logic its cones share: choosing cone by cone and summing loses it (on EPFL's arbiter, 6096 4-LUTs against whole collapsing's 1879). The result is the best of the whole circuit's two flows and the cuts. A flow is stopped after 600 s (30 s per cone when the cones are mapped one by one) and counts as failed, as when the BDDs blow up. LEKO and LEKU in 4-LUTs; the EPFL combinational suite [@amaru2015epfl] (commit `82d8cc6`) in 6-LUTs, against the suite's best results for size:

| Circuit | Reference | Rewrite | Collapse | Best cut | Best | Ratio |
|---|---|---|---|---|---|---|
| LEKO(G25) | 70 | 72 | 99 | 83 | 72 | 1.03 |
| LEKO(G125) | 525 | 564 | failed | – | 564 | 1.07 |
| LEKO(G625) | 3500 | 3858 | failed | – | 3858 | 1.10 |
| LEKO(G36) | 120 | 125 | failed | – | 125 | 1.04 |
| LEKO(G216) | 1080 | 1147 | failed | – | 1147 | 1.06 |
| LEKO(G1296) | 8640 | 9283 | failed | – | 9283 | 1.07 |
| LEKU-CB | 70 | 96 | 94 | 123 | 94 | 1.34 |
| EPFL arbiter | 259 | 2599 | 1392 | 2511 | 1392 | 5.37 |
| EPFL cavlc | 46 | 117 | 114 | **110** | 110 | 2.39 |
| EPFL ctrl | 25 | 28 | 28 | – | 28 | 1.12 |
| EPFL dec | 264 | 287 | 299 | – | 287 | 1.09 |
| EPFL i2c | 173 | 278 | 283 | 289 | 278 | 1.61 |
| EPFL int2float | 17 | 43 | 46 | **41** | 41 | 2.41 |
| EPFL mem_ctrl | 1669 | 9764 | failed | **7863** | 7863 | 4.71 |
| EPFL priority | 86 | 168 | 137 | **120** | 120 | 1.40 |
| EPFL router | 18 | 41 | 33 | 33 | 33 | 1.83 |
| EPFL adder | 129 | 200 | failed | – | 200 | 1.55 |
| EPFL bar | 512 | 512 | 512 | – | 512 | 1.00 |

The per-cone choice beats both whole flows on four of the eleven EPFL circuits: mem_ctrl by 19% (where whole collapsing fails), priority by 12%, cavlc and int2float by 4–5%. Elsewhere it changes nothing: on LEKO collapsing fails or loses on every cone, and on arbiter and i2c every cut loses the logic the groups share. It does not close the gap to the EPFL records (1.0–5.4×), which come from SAT-based exact resynthesis of subcircuits [@reichl2024eslim] rather than from a better choice of flow.

**Exact resynthesis of small windows (2026, this study, #7336).** The gap was then probed from the other side: can small windows of the mapped netlist be made smaller? `scripts/exact-resynth.mjs` starts from the better of the two whole flows above. It grows a window from each LUT through its neighbours: the LUTs it reads, those that read it, and those that read the same signals. A window holds at most 4 LUTs, 8 inputs and 3 outputs, and is rejected if it would make a loop. CP-SAT (OR-Tools) then searches for a network of K-LUTs with one LUT fewer that computes the window's outputs (`scripts/exact-resynth.py`). The search allows 3 s per window, and a circuit's windows together get 1800 s. Windows that do not overlap are replaced, the passes are repeated while they gain, and random simulation checks the result. The method resembles eSLIM's [@reichl2024eslim], with far smaller windows:

| Circuit | Reference | Mapped | Exact resynthesis | Gain |
|---|---|---|---|---|
| LEKO(G25) | 70 | 72 | 72 | 0% |
| LEKO(G125) | 525 | 564 | 558 | 1.1% |
| LEKO(G625) | 3500 | 3858 | 3813 | 1.2% |
| LEKO(G36) | 120 | 125 | 124 | 0.8% |
| LEKO(G216) | 1080 | 1147 | 1140 | 0.6% |
| LEKO(G1296) | 8640 | 9283 | 9219 | 0.7% |
| LEKU-CB | 70 | 94 | 87 | 7.4% |
| EPFL arbiter | 259 | 1392 | 1385 | 0.5% |
| EPFL cavlc | 46 | 114 | 108 | 5.3% |
| EPFL ctrl | 25 | 28 | 28 | 0% |
| EPFL dec | 264 | 287 | 287 | 0% |
| EPFL i2c | 173 | 278 | 273 | 1.8% |
| EPFL int2float | 17 | 43 | 41 | 4.7% |
| EPFL mem_ctrl | 1669 | 9764 | 9764 | 0% (budget spent) |
| EPFL priority | 86 | 137 | 137 | 0% |
| EPFL router | 18 | 33 | 33 | 0% |
| EPFL adder | 129 | 200 | 185 | 7.5% |
| EPFL bar | 512 | 512 | 512 | 0% |

Most windows are proved infeasible: the solver shows that no network with one LUT fewer exists, so `&satlut` has already left 4-LUT windows locally optimal. The gains are 0–2%, except where the mapping leaves local slack (adder 7.5%, LEKU-CB 7.4%, cavlc 5.3%, int2float 4.7%). They do not close the gap to the records: those need windows of tens of LUTs and hours of SAT [@reichl2024eslim]. LEKU-CB gains 7.4% (94 to 87 LUTs, 1.24× its bound instead of 1.34×): the collapsed mapping leaves slack there. Each flow of the first mapping runs under a 600 s limit, and a flow that passes it is skipped (#7472): without the limit, collapsing LEKO(G1296) ran for a day. LEKU-CD' (25 separate parts) was not run.

**Large windows, decomposition and strategies by size (2026, this study, #8180, #9250).** Two larger moves were then tried on the same mapped netlists. The first keeps the search of #7336 but gives it windows of up to 6 LUTs, 10 inputs and 3 outputs, each root's largest only, and lowers the count as long as a smaller network is found. It also uses don't-cares: when a window's inputs depend on at most 16 primary inputs, every pattern of those is evaluated, and the window is free on the patterns that never reach it. The second (`scripts/lut-decompose.mjs`) forgets the mapped structure and rebuilds the function from its truth tables by Ashenhurst–Curtis decomposition. It chooses at most K inputs to encode, counts the distinct columns they leave, and codes them in as few LUTs as it can, over many random restarts. Truth tables limit it to a few inputs, so the strategy depends on the circuit's size: one of at most 16 inputs is decomposed whole; in a larger one only the outputs with small cones (at most 14 inputs) are, and kept only when the whole circuit shrinks. The large windows follow in both cases, with 1800 s and 5 s per search. Yosys's SAT proves every changed circuit equal to its start. For the EPFL suite in 6-LUTs:

| Circuit | Record | Mapped | Small windows (#7336) | Large windows (#8180) | By size (#9250) |
|---|---|---|---|---|---|
| ctrl | 25 | 28 | 28 | 28 | 28 |
| int2float | 17 | 43 | 41 | 41 | 31 |
| cavlc | 46 | 114 | 108 | 110 | 69 |
| dec | 264 | 287 | 287 | 287 | 287 |
| router | 18 | 33 | 33 | 33 | 33 |
| priority | 86 | 137 | 137 | 137 | 137 |
| i2c | 173 | 278 | 273 | 277 | 274 |
| adder | 129 | 200 | 185 | 185 | 185 |
| bar | 512 | 512 | 512 | 512 | 512 |
| arbiter | 259 | 1392 | 1385 | 1390 | 1390 |
| mem_ctrl | 1669 | 9764 | 9764 | 9764 | 9764 |

Decomposition is what works on the two circuits with few inputs and slack: int2float loses 28% of its LUTs and cavlc 39%, most of it before any window. They still sit 1.8× and 1.5× above their records. Beyond 16 inputs it finds almost nothing. Larger windows are not better by themselves: each takes longer to search, so within the same time fewer are tried, and on cavlc and i2c the small windows end lower. On LEKO and LEKU-CB in 4-LUTs, where the decomposition gains nothing and the windows do all the work, the result is mixed in the same way: 1112 LUTs instead of 1140 on G216, 122 instead of 124 on G36 and 557 instead of 558 on G125, the same 72 on G25 and 87 on LEKU-CB, but 3835 instead of 3813 on G625 and 9244 instead of 9219 on G1296, where the time runs out. The searches are limited by wall-clock time on a machine shared with other work, so another run may differ by a few LUTs. The solver also hung twice, idle, and is now stopped past its time: arbiter's run with large windows alone was lost that way, and its figure is the run by size's, where the windows alone gained.

The same strategies were run on Silinx's twelve example designs, mapped by Yosys to 4-LUTs with carry chains (`scripts/lut-decompose-examples.mjs`, `synth_ice40`). The logic between registers, memories and carries is optimized, with cones of at most 10 inputs and 300 s of windows; the LUTs that read a carry are left alone:

| Example | LUTs | Saved | Gain | Logic levels |
|---|---|---|---|---|
| gates | 1 | 0 | 0% | 1 → 1 |
| traffic | 150 | 1 | 0.7% | 7 → 10 |
| blinky | 158 | 1 | 0.6% | 4 → 5 |
| lock | 241 | 2 | 0.8% | 5 → 5 |
| uart | 198 | 4 | 2.0% | 4 → 7 |
| isqrt | 97 | 2 | 2.1% | 4 → 5 |
| stopwatch | 758 | 1 | 0.1% | 7 → 7 |
| vga | 149 | 2 | 1.3% | 4 → 4 |
| clock | 323 | 10 | 3.1% | 8 → 9 |
| pong | 492 | 6 | 1.2% | 8 → 8 |
| micro80 | 459 | 0 | 0% | 7 → 7 |
| selftest | 199 | 7 | 3.5% | 6 → 7 |

Together they lose 36 of 3225 LUTs, 1.1%, for about five minutes a design (31 on stopwatch), and six of the twelve end with more logic levels, which the search does not count. Decomposing the cones one by one helps little because they share logic: in traffic, one decoder serves twelve cones, and rebuilding each alone duplicates it. The mapping of real course designs is thus close to what these methods can reach, and they are not part of Silinx's synthesis.

**Lower bounds on LUT count (2026, this study, #7478).** The gaps above are against best-known results, not against the optimum. `scripts/lut-bound.mjs` gives a proved lower bound instead, from three counting arguments. First, every distinct output function that is not trivial needs a LUT of its own, since one LUT computes one function. Second, an output that depends on n inputs needs ⌈(n−1)/(K−1)⌉ K-LUTs. Third, L LUTs have at most K·L input pins, and every input of the support U is read, as is every LUT except the m outputs' ones, so L ≥ ⌈(|U|−m)/(K−1)⌉. The facts they use are proved by simulation, never assumed: a dependence by two vectors one input apart, a difference by one vector. The simulation is exhaustive up to 16 inputs and uses 1024 random vectors beyond, so a fact the vectors miss is left out and the bound can only fall. All of the EPFL suite takes 8 s:

| Circuit | Inputs | Outputs | Bound | Best known | Best / bound |
|---|---|---|---|---|---|
| EPFL adder | 256 | 129 | 129 | 129 | **1.00** |
| EPFL ctrl | 7 | 26 | 25 | 25 | **1.00** |
| EPFL dec | 8 | 256 | 256 | 264 | 1.03 |
| EPFL i2c | 147 | 142 | 127 | 173 | 1.36 |
| EPFL arbiter | 256 | 129 | 128 | 259 | 2.02 |
| EPFL mem_ctrl | 1204 | 1231 | 705 | 1669 | 2.37 |
| EPFL int2float | 11 | 7 | 7 | 17 | 2.43 |
| EPFL bar | 135 | 128 | 128 | 512 | 4.00 |
| EPFL cavlc | 10 | 11 | 11 | 46 | 4.18 |
| EPFL router | 60 | 30 | 3 | 18 | 6.00 |
| EPFL priority | 128 | 8 | 4 | 86 | 21.5 |
| LEKO(G25) | 25 | 25 | 25 | 70 (optimum) | 2.80 |
| LEKO(G216) | 216 | 216 | 200 | 1080 (optimum) | 5.40 |
| LEKO(G1296) | 1296 | 1296 | 1134 | 8640 (optimum) | 7.62 |

The bound proves two EPFL records optimal, adder's and ctrl's: each needs one LUT per distinct output function, and the record has exactly that many. dec's is within 3%. Silinx's flows are therefore at most 1.43× from the optimum on adder (185 after exact resynthesis) and 1.12× on ctrl (28). Elsewhere these cheap bounds are weak: on LEKO, where the optimum is known, they sit 2.8–7.6× below it, so a large "best / bound" ratio says little about the real gap. Tight bounds on the remaining circuits need the LP or SAT relaxations of open problem 1.

**Recipe choice is a gap of its own.** Different recipes change QoR by double-digit percentages: 13% average for DRiLLS (p. 1) [@hosny2020drills] and ~30% area on some designs for FlowTune (p. 10) [@neto2023flowtune]. A fixed default script, such as the one an open flow runs, therefore sits at a design-dependent distance from the best reachable recipe. That distance is itself only bounded empirically.

## 5. Open problems

1. **No lower bounds on realistic designs.** All proven bounds in the table are local: depth on a fixed structure, small windows, 4–5-input databases, or constructed suites. A scalable lower bound on LUT count (LP or SAT relaxations over choice networks) would turn "best known" into "gap ≤ x%". Counting bounds (#7478) already prove two EPFL records optimal (adder, ctrl) and dec's within 3%, but sit 2.8–7.6× below LEKO's known optima.
2. **LEKU's structural gap is still open.** The rerun above (2026) shows the 2007 gaps on current tools: 2–3% on LEKO at best, 1.2× on LEKU-CB, and 4.6× on LEKU-CD' only by collapsing, 150× or more by rewriting. No flow finds the bound. Choosing collapsing or rewriting per group of cones (#6624) gains up to 19% on EPFL circuits where neither whole flow fits, but leaves the gap to exact resynthesis (1.0–5.4× on the EPFL suite) and LEKU-CB's (1.34×) open; exact resynthesis of windows of up to 4 LUTs (#7336) gains 0–7.5% and leaves it open too.
3. **Exact synthesis is limited to small windows.** It is practical up to about 5–6 inputs and for 2-input gates [@haaswijk2020sat; @amaru2017enabling]. Native K-LUT and carry-chain exact encodings, and their use at scale, are only beginning (eSLIM's partitioning, p. 1) [@reichl2024eslim]. On mapped netlists, 4-LUT windows are already locally optimal after `&satlut` (#7336). Windows of 6 LUTs and 10 inputs with don't-cares (#8180) gain a little more on some circuits and less on others, their searches being slower. Rebuilding a function from its truth table (#9250) takes 28–39% off two small EPFL circuits, but does not reach beyond 16 inputs. The remaining gain lies in much larger windows, where the encodings above stop scaling.
4. **Delay and routing gaps are unmeasured.** Ling et al. excluded timing (p. 427) [@ling2005optimality]. The exact-delay result covers gate delay without interconnect [@amaru2017enabling]. WireMap shows that mapping choices change wirelength by 8.5% (p. 1) [@jang2009wiremap], but no study bounds the delay gap after place and route.
5. **No common reference for recipe search.** Learned and bandit methods report against different baselines (`resyn2`, expert scripts, default flows) on different suites [@hosny2020drills; @grosnit2022boils; @neto2023flowtune]. There is no "optimal recipe" reference for any benchmark.
6. **FPGA primitives are missing from optimality studies.** LEKO and LEKU target plain 4-LUTs (pp. 231, 236) [@cong2007optimality]. Carry chains, fracturable LUTs and DSPs are absent from every optimality study in the corpus searched (Appendix A).

## 6. Where Silinx fits

Silinx's open flow (Yosys WASM, ABC LUT mapping, then pack, place and route) uses exactly the heuristic stack above: ABC rewriting, priority-cut mapping with area recovery, and a fixed script [@yosyshq2026yosys; @mishchenko2007priority]. Its target, the Spartan-3E LUT4, matches the K=4 of LEKO/LEKU (pp. 231, 236) [@cong2007optimality]. That makes two cheap, rigorous measurements possible:

- **The mapping gap.** Measured (§4): Silinx's scripts are 6–23% above LEKO's optima, where `&satlut` reaches 3% on the G5 family; that is the slack a SAT area-recovery pass could take.
- **Local slack on the course examples.** Measured (§4, #9250): eSLIM-style exact resynthesis [@reichl2024eslim] and decomposition in 4-LUTs take 1.1% off the twelve examples, often at the cost of logic levels.

The existing comparison with XST measures a gap against a commercial flow, not against an optimum.
