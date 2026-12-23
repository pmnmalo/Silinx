# Optimality gaps in automatic synthesis and optimisation for FPGAs: a state-of-the-art review

Pedro Maló, 2026-11-28 (draft 1). Bibliography: `optimality-gaps.bib`. LaTeX: `optimality-gaps.tex`.

## Abstract

Every stage of the FPGA design flow, from high-level synthesis (HLS) to routing, solves an NP-hard problem with
heuristics that report a result but not its distance from the optimum. This review asks, for each stage, what is
actually known about that distance: which exact methods exist and at what scale, which lower bounds or benchmarks
with known optima have been published, how large the measured gaps are, and which questions remain open. It covers
seven fronts: HLS scheduling, pipelining and binding; logic synthesis and technology mapping; packing and placement;
routing; predictability of quality of results (QoR); machine learning applied to EDA optimisation; and the
equivalence and correctness of aggressive optimisations. FPGAs are the core; ASIC work is included where it is the
reference for a technique. The review finds that optimality gaps are well characterised only where a benchmark with
a known optimum or a known upper bound was built (LEKO for mapping, PEKO and T-PEKO for placement, ILP-solved loops
for modulo scheduling; LEKU's upper bounds give lower bounds on the gap), and that these benchmarks are synthetic
instances (ASIC standard cells for PEKO, plain 4-LUTs for LEKO/LEKU, a simplified delay model for T-PEKO), date from
2003–2019 and were measured with tools of their time; where they were revisited, the gap moved quickly (PEKO's 2× in
2003 was roughly 20 % by 2005–06). No published work found certifies a congestion-aware routed-delay lower bound, or
any routed-delay bound on current benchmarks or devices, an end-to-end gap from C to the final clock period, or a
calibrated confidence interval for early QoR predictions on a real device. These gaps motivate the research line of
the Silinx open toolchain (issue #6091).

## 1. Introduction

Automatic synthesis turns a description (C/C++, HDL, a drawing) into a configuration of a device. Each stage makes
choices among exponentially many alternatives: when each operation runs and on which unit (HLS), which network of
gates and LUTs computes each function (logic synthesis), where each cell goes (placement), and which wires carry each
signal (routing). The underlying problems are NP-hard (§§2–5), and the stages depend on one another circularly: the
clock period depends on routing, routing on placement, placement on timing estimates, and HLS schedules against delay
models that are only confirmed after routing. Industrial and academic tools resolve these problems with heuristics,
iterate between stages, and stop when a budget is spent or the constraints are met.

The consequence is that a tool's result says nothing about what was possible. A design that closes at 137 MHz may
have admitted 160 MHz; a mapping of 180 slices may have admitted 140. Three kinds of evidence can bound this
uncertainty:

1. **exact methods** (ILP, SAT/SMT, constraint programming, enumeration), which give the optimum on instances small
   enough to solve;
2. **benchmarks with a known optimum**, built so that the optimum is known by construction, against which heuristics
   at realistic scale can be measured;
3. **lower bounds** (relaxations, combinatorial bounds), which give a certified "no better than" for any instance.

The review organises the literature of each stage around these three kinds of evidence, and adds three fronts that
cut across the stages: predictability (how early and how well QoR can be known), machine learning (whether learned
optimisers close more of the gap than tuned heuristics) and equivalence (what it costs to prove that an aggressive
optimisation preserved the design's behaviour).

**Scope.** FPGAs are the core: Xilinx/AMD and Intel/Altera architectures, Lattice iCE40/ECP5, Gowin, the academic
architectures of VPR/VTR, and the open flows (Yosys, ABC, nextpnr, VTR, RapidWright). ASIC work is included where it
is the reference for a technique (analytical placement, macro placement by reinforcement learning, sequential
equivalence checking).

**Contributions.** (i) A per-stage account of the known optimality gaps, with every number traced to the page or
table of a source that was read; (ii) comparison tables per front (method, instance sizes, baseline, reported gap,
artifacts); (iii) a cross-cutting synthesis of the open problems (§9); (iv) the position of an open educational
toolchain, Silinx, with respect to them (§10).

### 1.1 Method

The review was conducted per front, by systematic search and snowballing, between 2026-11-28 and its date of
publication. Each front's queries, sources, inclusion and exclusion criteria and counts are in Appendix A.

- **Sources.** DAC, ICCAD, DATE, ASP-DAC, ISPD, IWLS, MLCAD, FPGA (ISFPGA), FPL, FCCM, FMCAD, CAV, TCAD, TRETS, TVLSI,
  TODAES, Nature/PNAS (for the macro-placement debate), arXiv, and the source code and documentation of the open
  tools.
- **Inclusion.** Work that proposes an exact method, a lower bound, a benchmark with a known optimum, a measurement
  of a heuristic against the optimum or against another reference (commercial tool, hand design, post-route result),
  or a widely used heuristic that is the baseline of such measurements.
- **Evidence rule.** A number is reported only when it was read in a fetched full text, with its page, table or
  section. A statement taken only from an abstract is marked *[abstract]*; one that could not be checked at all is
  marked *[unverified]*, with the reason in Appendix A. Every bibliography entry's metadata (title, authors, venue,
  year, DOI) was checked against Crossref, dblp, arXiv or the paper's first page; the exceptions are noted in the
  entry.
- **Limits.** Papers behind publisher paywalls with no author copy or preprint could not be read; their claims are
  marked. Some authors' institutional hosts refused automated access. The marks are listed in Appendix A so that a
  reader with access can close them.

| Front | Section | Words | References | Full texts read |
|---|---|---|---|---|
| High-level synthesis | §2 | 4,276 | 43 | 25 |
| Logic synthesis and mapping | §3 | 3,533 | 49 | 28 |
| Packing and placement | §4 | 3,955 | 56 | 24 + nextpnr source |
| Routing | §5 | 3,557 | 42 | 13 + nextpnr source |
| Predictability | §6 | 3,715 | 59 | 24 |
| Machine learning for EDA | §7 | 3,431 | 51 | 36 |
| Equivalence and correctness | §8 | 2,909 | 64 | 18 |

The merged bibliography has 331 distinct works cited (some fronts cite the same work). The marks *[abstract]* and
*[unverified]* that remain are listed per front in Appendix A.

## 2. High-level synthesis: scheduling, pipelining, allocation, binding and their physical co-optimisation

*Section of the review "Optimality gaps in automatic synthesis and optimisation for FPGAs". Method, queries and
counts: Appendix A. Bibliography: the bibliography. Convention: a number is given only when it was read in a fetched
full text, with its page or table (PDF page "p." unless the article's own pagination is named); a statement taken from
an abstract or a search-engine summary only is marked [abstract]; one not checked at all is marked [unverified].*

### 2.1 Problem definition and complexity

High-level synthesis (HLS) compiles an untimed program (C/C++, or an MLIR dialect) into a register-transfer-level
microarchitecture. After front-end transformations (inlining, loop unrolling, array partitioning, polyhedral
restructuring) the core of an HLS tool solves four coupled combinatorial problems on a control/data-flow graph (CDFG)
[@cong2011hls; @nane2016survey; @cong2022hlstoday]:

1. **Scheduling**: assign each operation *i* a control step *s_i* (an integer clock cycle) such that the dependences
   (*s_j − s_i ≥ d_i*), the clock period (chains of combinational operators within one cycle), the latency bounds and
   the resource limits (at most *a_k* operations of type *k* in any step) hold, minimising latency, or resources at a
   given latency.
2. **Modulo scheduling (loop pipelining)**: for a loop body, find the smallest initiation interval (II) λ and a
   schedule in which the resource constraint holds modulo λ (the modulo reservation table), with loop-carried
   dependences *s_j − s_i ≥ d_i − λ·dist_ij*. The objective is bi-criteria: II first, schedule length second
   [@oppermann2019exact, §2].
3. **Allocation**: how many instances of each functional-unit type, register and memory port to provide.
4. **Binding**: which instance executes each operation (functional-unit binding) and which register holds each value
   (register binding), which fixes the multiplexers and the wiring.

*Complexity.* Resource-constrained scheduling is the resource-constrained project scheduling problem and is NP-hard
even with unit latencies and one resource type; modulo scheduling with resource constraints is likewise NP-hard
[@oppermann2019exact, §5.5 "the NP-hard nature of the underlying problem"]. Two special cases are polynomial and
matter in practice: (a) scheduling with only difference constraints (dependences, latency, relative timing) is a
linear program whose constraint matrix is totally unimodular, so its LP optimum is integral — the basis of SDC
scheduling [@cong2006sdc; @dai2018sds, §2, p. 2]; (b) the resource-free cyclic problem (recurrence-constrained
minimum II) is polynomial [@oppermann2019exact, footnote 5 citing de Dinechin]. Register binding on an interval graph
(straight-line code, no loops) is solved optimally by the left-edge algorithm [@kurdahi1987real]; with loops
(circular-arc graphs) and with multiplexer cost it becomes NP-hard, which motivated weighted bipartite matching
heuristics [@huang1990bipartite]. Joint scheduling+binding with interconnect cost is NP-hard in every formulation
reviewed here.

The *optimality gap* of interest is therefore of three kinds: (i) the gap of a heuristic to the optimum of the
**model** (e.g. Modulo SDC's II against the proven-minimum II), measurable only where exact methods scale; (ii) the
gap between the model and the **post-implementation** reality (delay estimates, LUT mapping, routing), which can
make a model-optimal schedule worse on the board; and (iii) the end-to-end gap between HLS output and hand-written
RTL, which bundles both with front-end and microarchitecture choices.

### 2.2 Taxonomy

#### 2.2.1 Heuristic schedulers

*List scheduling* (priority-ordered, cycle-by-cycle) is the default resource-constrained heuristic in most tools and
the baseline of nearly every exact-method paper. *Force-directed scheduling* [@paulin1989fds] balances the expected
resource usage ("distribution graphs") over the time frames of each operation, for time-constrained scheduling of
ASIC datapaths. *Iterative modulo scheduling* [@rau1996ims] introduced the II search with a modulo reservation table
and bounded backtracking that all later pipelining heuristics follow.

The *SDC* formulation [@cong2006sdc] encodes dependences, chaining, latency and relative-timing constraints as
difference constraints, solves them as an LP (integral by total unimodularity), and handles resource limits
heuristically by adding ordering edges between operations of the same type chosen by a priority. It is the scheduler
of LegUp [@canis2011legup], of Vivado/Vitis HLS's ancestry (AutoPilot, per [@cong2011hls]), and of Google XLS
[@ye2024isdc]. Its weakness is precisely the resource constraint: "SDC can simply pick one particular linear ordering
heuristically and without knowledge of whether it is optimal" [@dai2018sds, p. 138]. Zhang and Liu apply SDC to modulo scheduling for pipeline
synthesis [@zhang2013sdcmodulo] [unverified]; *Modulo SDC* [@canis2014modulosdc] extends SDC to pipelining with a backtracking mechanism over the modulo reservation table and recurrence
minimisation by associative restructuring. *Non-iterative SDC modulo scheduling* [@desouzarosa2021nisdc] removes the
II iteration [abstract]. SDC has been extended to physical concerns: mapping-aware scheduling that accounts for LUT
packing of chained logic [@tan2015mappingaware], placement- and routing-directed scheduling/binding
[@zheng2014prhls], resource-aware throughput optimisation [@li2015resourceaware], and iterative scheduling fed back
from downstream logic synthesis (ISDC) [@ye2024isdc].

Binding heuristics: left-edge for registers [@kurdahi1987real], weighted bipartite matching for functional units and
registers with interconnect cost [@huang1990bipartite], and register-minimising modulo binding [@sittel2018regmin].

#### 2.2.2 Exact methods

*ILP.* FAST/ILP formulations of time- and resource-constrained scheduling with time-indexed binary variables
[@hwang1991formal] are the classical exact reference; integrated scheduling+binding ILPs appeared at the same time
[@balakrishnan1989integrated]. For modulo scheduling: Eichenberger and Davidson's structured formulation
[@eichenberger1997efficient] (from VLIW compilation), Altman and Gao's enumeration [@altman1998enumeration], and
Moovac [@oppermann2016moovac; @oppermann2019exact], which models resource conflicts with overlap variables and
integrates the II search into one ILP (Moovac-I). Register-minimising modulo scheduling with binding as an ILP:
[@sittel2018regmin].

*Constraint programming.* Finite-domain CP formulations of scheduling and resource assignment
[@kuchcinski2003constraints] handle heterogeneous constraints (e.g. pipelined units, multiple resource types)
declaratively [content unverified beyond metadata].

*SAT/SMT hybrids.* The joint SDC+SAT scheduler (SDS) of Dai, Liu and Zhang [@dai2018sds] keeps the difference
constraints in an SDC theory solver and encodes the resource-sharing decisions as Boolean variables, with
conflict-driven learning between the two. SDS+ [@dai2019sdsp] extends it to modulo scheduling with graph reduction
(strongly-connected components scheduled separately).

#### 2.2.3 Dynamic scheduling

Dynamatic [@josipovic2018dss; @josipovic2021csm; @xu2026mlir] avoids the static schedule altogether: operations
fire on handshake tokens (elastic/dataflow circuits), which wins when control flow or memory dependences are
unpredictable, at the cost of area. Hybrid static/dynamic scheduling [@cheng2020dss] keeps static islands inside a
dynamic circuit. Here "optimality" moves from the schedule to buffer placement and sizing, typically an MILP
[@josipovic2021csm, p. 10].

#### 2.2.4 Learned and data-driven methods

Learning enters HLS in two places: (a) as a scheduler policy — a deep-reinforcement-learning list scheduler
[@chen2019drl] — and (b) as a cost model that replaces the delay/area estimates the exact and heuristic schedulers
both rely on: QoR estimation from HLS reports [@dai2018fast] and GNN-predicted operator delays after mapping
[@ustun2020delay]. Design-space exploration of pragmas (unroll, pipeline, partition) over a front-end IR is the
domain of ScaleHLS [@ye2022scalehls; @ye2022scalehlsdac], HeteroCL [@lai2019heterocl] and polyhedral approaches
[@pouchet2013polyhedral]; it is outside the scheduling core but can move end-to-end QoR far more than the scheduler does (§2.4.4).

#### 2.2.5 HLS–physical co-optimisation

The schedule fixes the pipeline depth that the physical design must then close. Coarse-grained co-optimisation
couples HLS with floorplanning: AutoBridge [@guo2021autobridge] assigns each dataflow task to a device slot (2×N
grid of a multi-die FPGA) by iterative bipartitioning (an ILP per split) and pipelines every slot-crossing FIFO,
balancing latency so throughput is unchanged; TAPA [@chi2021tapa; @guo2023tapa] generalises it into a task-parallel
framework. Fine-grained co-optimisation feeds placement/routing or logic-synthesis results back into scheduling
[@zheng2014prhls; @tan2015mappingaware; @ye2024isdc]. Calyx [@nigam2021calyx] and CIRCT expose an IR in which
these passes can be composed.

### 2.3 Comparison table

Legend: *Gap / QoR* is as reported by the authors; "opt." = proven optimal; [abstract] / [unverified] as above.
*Artifacts*: open source code or public benchmark set as stated in the paper or project page.

| Work | Year | Problem | Method | Instance sizes | Baseline | Reported optimality gap or QoR | Artifacts |
|---|---|---|---|---|---|---|---|
| Paulin & Knight [@paulin1989fds] | 1989 | TC scheduling | Force-directed heuristic | small DSP DFGs [unverified] | — | no optimality measure [unverified] | — |
| Hwang, Lee, Hsu [@hwang1991formal] | 1991 | RC/TC scheduling (+pipelining) | ILP (FAST) | small DFGs [unverified] | heuristics | exact on its instances [unverified] | — |
| Balakrishnan & Marwedel [@balakrishnan1989integrated] | 1989 | Joint scheduling+binding | ILP | small [unverified] | — | exact [unverified] | — |
| Kurdahi & Parker [@kurdahi1987real] | 1987 | Register binding | Left-edge | straight-line code | — | optimal register count on interval graphs (theory) | — |
| Huang et al. [@huang1990bipartite] | 1990 | FU/register binding | Weighted bipartite matching | small [unverified] | prior binders | [unverified] | — |
| Rau [@rau1996ims] | 1996 | Modulo scheduling | Iterative modulo scheduling | 1327 loops (Perfect Club, SPEC, Livermore) | MII lower bound | MII achieved for 96 % of loops (p. 49, Table V) | — |
| Eichenberger & Davidson [@eichenberger1997efficient] | 1997 | Modulo scheduling | ILP (structured) | VLIW loops | — | exact | — |
| Altman & Gao [@altman1998enumeration] | 1998 | Modulo scheduling | Enumeration | VLIW loops | — | exact | — |
| Kuchcinski [@kuchcinski2003constraints] | 2003 | Scheduling + assignment | CP (finite domain) | [unverified] | — | exact or anytime [unverified] | JaCoP [unverified] |
| Cong & Zhang, SDC [@cong2006sdc] | 2006 | Scheduling with chaining, latency, timing | LP on difference constraints; resources by heuristic orderings | — | — | optimal for difference constraints only; resource part heuristic [@dai2018sds, p. 138] | in LegUp/XLS |
| LegUp [@canis2011legup] | 2011 | Full HLS | SDC + binding heuristics | CHStone | — | — | open (historical) |
| Canis et al., Modulo SDC [@canis2014modulosdc] | 2014 | Modulo scheduling | SDC + backtracking | benchmark suite (abstract) | prior modulo schedulers, a commercial tool | geomean circuit wall-clock time (cycles × clock period, not tool run time) −32 % vs prior work, −29 % vs a commercial tool (p. 1; defined p. 6); heuristic, see Moovac rows | in LegUp |
| Tan et al. [@tan2015mappingaware] | 2015 | Scheduling w/ LUT mapping | Mapping-aware SDC | kernels + real-life applications (Sec. 5, pp. 197–198) | commercial HLS tool | up to 60 % lower latency, timing met (Sec. 5.2, p. 197) | — |
| Zheng et al. [@zheng2014prhls] | 2014 | Scheduling/binding w/ P&R feedback | Iterative | [unverified] | HLS w/o feedback | [unverified] | — |
| Li et al. [@li2015resourceaware] | 2015 | Throughput under resources | Optimisation (pipelining+sharing) | [unverified] | — | [unverified] | — |
| Oppermann et al., Moovac [@oppermann2016moovac] | 2016 | Modulo scheduling | ILP (overlap vars) | CHStone, MachSuite loops; e.g. adpcm 30 loops, avg 94 ops (p. 8) | Modulo SDC, Eichenberger ILP | 85 % of loops at the lower-bound II; "Modulo SDC … finding optimal schedules for the majority of loops" (p. 8) | — |
| Oppermann et al. [@oppermann2019exact] | 2019 | Modulo scheduling, II + length | ILP (Moovac-S, Moovac-I) | 188 distinct loops, 19–2654 ops (median 54), up to 221 res.-limited ops (Table 4, 8:17) | Modulo SDC, Eichenberger | proven-optimal II for 179/188 (abstract p. 1); Modulo SDC misses best-known IIs by ≥ 77 in total over 20 loops (8:19); fastest exact config 15.7 min for all 188 (8:19); Gurobi 8.0 | — |
| Sittel et al. [@sittel2018regmin] | 2018 | Modulo sched. + binding, min. registers | ILP | 368 graphs from CHStone, MachSuite, Origami HLS (p. 270) | minimum-lifetime approaches | 30.4 % fewer registers on average (abstract, p. 265) | HatScheT [unverified] |
| Dai, Liu, Zhang, SDS [@dai2018sds] | 2018 | RC scheduling (latency) | SDC + SAT, conflict-driven learning | 44–857 ops (Table 1, p. 144); CHStone 279–2255 ops (Table 3, p. 145) | ILP (CPLEX, CBC); LegUp SDC | optimal latency vs LegUp's SDC: e.g. HONDA 27 vs 33, ARAI 8 vs 9, CHEM 85 vs 89, U5ML 261 vs 264 cycles (Table 1); 11–2080× faster than CPLEX; CHEM: CPLEX/CBC timeout at 300 s, SDS 1.42 s; CHStone: states reduced only in ADPCM, AES, BLOWFISH (Table 3), more under 1 port/1 multiplier (Table 4) | integrated in LegUp |
| Dai & Zhang, SDS+ [@dai2019sdsp] | 2019 | Modulo scheduling (exact) | SDC + SAT + SCC graph reduction | 350 loops of CHStone+MachSuite, classified trivial/easy/challenging (p. 5); e.g. DFSIN1 2651 ops / 74 res.-constrained (Table 1, p. 6) | ILP (Eichenberger formulation, CPLEX) | same optimal II; > 2 orders of magnitude faster on the hardest loops; DFSIN1 ILP timeout, SDS+ 606 s (Table 1) | — |
| de Souza Rosa et al. [@desouzarosa2021nisdc] | 2021 | Modulo scheduling | Non-iterative SDC | two loop benchmark sets (p. 6) | Modulo SDC | 2.46× shorter design-space exploration (geomean) (abstract, p. 1) | — |
| Josipović et al., Dynamatic [@josipovic2018dss; @josipovic2021csm] | 2018/21 | Dynamic scheduling | Elastic dataflow circuits; MILP buffer placement ([@josipovic2021csm] p. 10) | small kernels (FIR, MatVec, Matrix Power, Newton-Raphson…; [@josipovic2021csm] p. 17, Fig. 15) | Vivado HLS (static) | faster on irregular code at area cost; the 2021 survey only plots it, normalised (p. 17, Fig. 15), no numbers in the text | open (github.com/EPFL-LAP/dynamatic, [@xu2026mlir] p. 1) |
| Cheng et al. [@cheng2020dss] | 2020 | Static/dynamic hybrid | Static islands in dataflow circuit | "a range of applications" | pure dynamic / pure static | 74 % of the area savings of going static, 135 % of the performance benefit of going dynamic (p. 1) | open (p. 2) |
| Chen & Shen [@chen2019drl] | 2019 | RC scheduling | Deep RL (list priority) | random DAGs of ≤ 50 nodes for training (p. 5) | ASAP, ILP | up to 74 % less resource than ASAP, gap to the ILP optimum "very small" (p. 1) | — |
| Ustun et al. [@ustun2020delay] | 2020 | Delay estimation | GNN | microbenchmarks + MachSuite (Sec. 4) | Vivado HLS delay estimates | 72 % lower RMSE of operation delay (Sec. 1, p. 2) | — |
| Dai et al. [@dai2018fast] | 2018 | QoR estimation | ML on HLS reports | 1,300 samples, 65 designs, four 7-series devices (p. 130) | HLS reports | HLS LUT RAE 99.6–141.2 %, XGBoost 2.6–6.2 % (Table III, p. 131) | — |
| Ye et al., ScaleHLS [@ye2022scalehls] | 2022 | Directive DSE / IR | MLIR multi-level + DSE | kernels and DNNs | Vivado HLS baseline | "up to 768.1×" (kernels), "up to 3825.0×" (DNNs) better performance than unoptimised baseline (p. 1) | open |
| Guo et al., AutoBridge [@guo2021autobridge] | 2021 | HLS + floorplanning + pipelining | ILP bipartitioning, latency balancing | 43 design configurations (p. 1) | Vitis HLS + Vivado default | avg. 147 → 297 MHz (+102 %), no throughput loss; 16 unroutable designs reach 274 MHz avg. (p. 1) | open (TAPA) |
| Chi/Guo et al., TAPA [@chi2021tapa; @guo2023tapa] | 2021/23 | Task-parallel HLS + floorplanning | framework + AutoBridge | 43 designs [@guo2023tapa, p. 1] | Vitis | avg. frequency 147 → 297 MHz (+102 %), no throughput loss; 16 unroutable designs reach 274 MHz avg. [@guo2023tapa, p. 1] | open |
| Ye et al., ISDC [@ye2024isdc] | 2024 | Scheduling with logic-synthesis feedback | Iterative SDC with subgraph extraction | XLS benchmarks incl. sha256 (p. 4) | XLS SDC | −28.5 % registers avg., at 40.8× scheduling time; sha256 54.7 min vs 4.7 min; uses 39.1 % extra slack (p. 4) | open (google/xls) |
| Lahti et al. [@lahti2019there] | 2019 | HLS vs hand RTL | Literature study + case study | 46 papers, 118 applications (p. 898) | hand RTL | RTL QoR still better on average; HLS ≈ ⅓ development time, > 4× productivity (p. 898); HLS uses 41 % more basic FPGA resources (p. 901) | — |
| Nane et al. [@nane2016survey] | 2016 | Tool comparison | Survey + evaluation of 4 tools | CHStone (Sec. IV) | — | one commercial and three academic tools compared on common C benchmarks (abstract, p. 1591) | — |

### 2.4 What is known about the optimality gaps

#### 2.4.1 Non-pipelined resource-constrained scheduling: the gap exists, it is small on average, and it is visible only when resources bind

The cleanest measurement is SDS [@dai2018sds]. On nine DSP/control DFGs of 44 to 857 operations under tight
resource constraints, the exact optimum is 1 to 6 cycles shorter than LegUp's SDC heuristic (Table 1, p. 144): ARAI 8
vs 9, PR 12 vs 14, WANG 12 vs 14, LEE 12 vs 14, MCM 15 vs 16, DIR 14 vs 15, HONDA 27 vs 33, CHEM 85 vs 89, U5ML 261
vs 264 — that is a heuristic excess of 1 % (U5ML) to 22 % (HONDA) in latency. On CHStone in LegUp with its default
constraints, however, the exact scheduler reduces the number of states only in ADPCM (58 → 54 in one function), AES
(46 → 42) and BLOWFISH (74 → 70) and leaves the rest unchanged (Table 3, p. 145); the clock period moves by a few
percent either way, attributed by the authors to inaccurate delay estimation (p. 145). Under tightened constraints (one
memory port, one multiplier) the gap widens (Table 4: ADPCM 64 → 60, BLOWFISH 118 → 108, DFMUL 7 → 6). The lesson
is that the scheduling gap is *instance-dependent*: real programs are rarely dominated by resource constraints at
default settings, so the average gap is small, but the gap reappears exactly in the area-constrained regime that
matters for small FPGAs.

Equally important, exactness has stopped being prohibitively expensive: SDS solved the same instances 11× to 2080×
faster than CPLEX, and CHEM (349 ops) in 1.42 s where CPLEX and CBC timed out at 300 s (Table 1).

#### 2.4.2 Modulo scheduling: the heuristic is optimal for most loops, with a heavy tail

Moovac's two studies give the best-documented answer for loop pipelining. On CHStone and MachSuite, 85 % of loops
are scheduled at the lower-bound II and "the state-of-the-art Modulo SDC heuristic is actually finding optimal
schedules for the majority of loops" [@oppermann2016moovac, p. 8]. The journal study [@oppermann2019exact] scaled
this to 188 distinct loops (from 354, after removing 166 isomorphic ones; 19–2654 operations, Table 4, 8:17) with
four time limits and three schedule-length bounds: the exact Moovac-I proves the optimal II for 179 loops (abstract)
and schedules all 188 in 15.7 min in its fastest configuration (8:19), while Modulo SDC "lacks the capability to prove
optimality of its solutions, and misses the best-known IIs by at least 77, spread over 20 instances" (8:19) — i.e.
≈ 11 % of loops are scheduled at a worse II by the heuristic, and since throughput is inversely proportional to II,
the throughput loss on those loops can be large even when the average gap is small. Conversely, on a few large loops
(CHStone adpcm, MachSuite aes) the ILP times out and the heuristic is better within the budget
[@oppermann2016moovac, p. 8]: neither method dominates, and a portfolio (first feasible of Moovac or Modulo SDC)
scheduled all loops in 429 min vs 489 (Moovac) and 753 (Modulo SDC) [@oppermann2016moovac, p. 8].

SDS+ [@dai2019sdsp] attacks the tail: on 350 loops it shows that most are trivial after SCC graph reduction (no
exact search needed, p. 5), and on the challenging ones it is more than two orders of magnitude faster than the
best ILP, solving DFSIN1 (2651 operations) in 606 s where the ILP timed out (Table 1, p. 6).

Note the benchmark bias: all of these studies use CHStone and MachSuite loops scheduled by an academic front end
(LegUp or Nymble), with simple resource models (one load/store port per memory, small FP unit counts: Table 3 of
[@oppermann2019exact]). No study in the corpus searched (Appendix A) measures the II gap of a commercial tool (Vitis HLS, Catapult, Stratus) against a
proven optimum on the same loops.

#### 2.4.3 The model–reality gap: a hypothesis

Several results suggest that the delay and area model, not the search, may be the binding limitation. They come from
unrelated experiments (different designs, flows and metrics), so they support a hypothesis to be tested on the same
designs, not a measured comparison:

- In SDS's CHStone experiment the achieved clock period exceeds the 10 ns target for several benchmarks "regardless
  of the scheduling approach", attributed to "inaccurate delay estimation in HLS tools" [@dai2018sds, p. 145].
- ISDC [@ye2024isdc] keeps the SDC algorithm and only corrects its delays with feedback from downstream logic
  synthesis; that alone removes 28.5 % of the pipeline registers on average (p. 4), more than the exact schedulers
  gain over SDC on CHStone. The price is a 40.8× longer scheduling time.
- Mapping-aware scheduling [@tan2015mappingaware], P&R-directed HLS [@zheng2014prhls] and GNN delay prediction
  [@ustun2020delay] are all motivated by the mismatch between pre-characterised operator delays and the post-mapping
  LUT depth (Sec. 1 of each).
- At the system level, AutoBridge [@guo2021autobridge] doubles the average frequency of 43 dataflow designs (147 →
  297 MHz) and makes 16 unroutable ones routable (274 MHz), without changing the schedule's throughput (p. 1). No
  scheduling-optimality improvement reported in the literature comes close to this factor on large designs.

Hence the most consequential "gap" in HLS today may well be between what the scheduler optimises and what the
implementation delivers; no study has measured both gaps on the same designs (open problem 2 of §2.9). An exact scheduler on an inexact model is exact only in name.

#### 2.4.4 The end-to-end gap to hand RTL

Lahti et al. [@lahti2019there] surveyed 46 papers and 118 applications and conclude that hand RTL still has better
QoR on average while HLS takes about a third of the development time [@lahti2019there, p. 898]; per metric, HLS is clearly
inferior in performance and execution time, less so in latency and maximum frequency, and uses 41 % more basic FPGA
resources than RTL on average [@lahti2019there, p. 901]. ScaleHLS's speedups of up to 768.1× and
3825.0× (p. 1) are relative to an *unoptimised* HLS baseline and measure the value of directive/loop transformation,
not a gap to an optimum. Cheng et al. [@cheng2020dss, p. 1] quantify the static–dynamic trade-off (74 % of the area
savings and 135 % of the performance benefit), showing that the scheduling *paradigm* moves QoR far more than
scheduler optimality within one paradigm.

#### 2.4.5 Binding and joint formulations

There is no modern, open, large-scale measurement of the gap of binding heuristics (left-edge, bipartite matching
[@huang1990bipartite]) against exact joint scheduling+binding with multiplexer and wiring cost on FPGA. The ILP for
modulo scheduling with register binding [@sittel2018regmin] and CP formulations [@kuchcinski2003constraints] exist,
but their reported instance sizes and gaps were not verifiable here [unverified]. On FPGAs, where a 2:1 multiplexer
costs a LUT per bit, sharing a cheap adder is usually a loss, so the relevant objective (LUTs after mapping) differs
from the classical ASIC objective (functional-unit count), and classical binding optimality results do not transfer.

### 2.5 Open problems, justified by the table

1. **Exact scheduling on a post-mapping cost model.** The table's exact methods (Moovac, SDS, SDS+) optimise
   cycle counts on pre-characterised delays; the largest QoR wins (ISDC −28.5 % registers, AutoBridge +102 % Fmax)
   come from better models or physical coupling, not search (in unrelated experiments: a hypothesis, §2.4.3). An exact or bounded-gap scheduler whose objective is the
   post-LUT-mapping delay and area (a joint scheduling/technology-mapping formulation in the spirit of
   [@tan2015mappingaware]) is open.
2. **Lower bounds for the hard tail.** Exact modulo scheduling now proves optimality for ≈ 95 % of benchmark loops
   (179/188 [@oppermann2019exact]); the remainder are the largest loops, where ILP times out and the heuristic is
   better [@oppermann2016moovac]. Tight, cheap II and schedule-length lower bounds (beyond the ResMII/RecMII bound)
   that certify a heuristic's result on these loops are missing.
3. **Benchmarks of commercial tools against proven optima.** Every gap number in §2.4.1–4.2 is measured on an academic
   flow (LegUp, Nymble) with CHStone/MachSuite and simplified resource models. A public set of scheduling instances
   exported from production tools (with their real operator libraries and memory port models), with proven optima, is
   needed to know the gap of Vitis HLS, Catapult or Bambu [@ferrandi2021bambu]; the TU Darmstadt/Kassel graphs used by
   [@dai2019sdsp] are a seed.
4. **Joint scheduling + binding + interconnect at FPGA cost.** No row of the table measures the binding gap at
   modern scale; FPGA multiplexer costs make the classical ASIC results inapplicable (§2.4.5).
5. **Optimality across paradigms.** Dynamic, static and hybrid scheduling [@josipovic2018dss; @cheng2020dss] trade
   area and throughput by large factors, but there is no formulation that chooses the paradigm per region with an
   optimality guarantee; buffer placement in dataflow circuits is solved by MILP on a throughput model whose own gap to
   the measured circuit is not quantified.
6. **Learned components with guarantees.** Learned schedulers and cost models [@chen2019drl; @ustun2020delay;
   @dai2018fast] report accuracy or average QoR, never a gap to a proven optimum; a learned model inside an exact
   solver (e.g. learned bounds or branching) is unexplored in HLS.
7. **Floorplan-aware scheduling below the task level.** AutoBridge works at dataflow-task granularity on multi-die
   devices; for small single-die devices (the teaching boards of this project) the analogous question — whether
   pipelining decisions should be taken with placement knowledge inside one function — is open.

### 2.6 Relevance to Silinx

Silinx's own HLS (C/C++ to HDL) sits in the small-device, area-constrained regime where §2.4.1 shows the exact–heuristic
gap re-appears (resource-bound schedules), and where §2.4.3 shows the delay model of the target (Spartan-3E LUT4,
iCE40, ECP5) matters more than search. For a teaching tool, an exact scheduler of the SDS/Moovac kind is feasible at
the sizes of course designs (tens to hundreds of operations: SDS solves 857 operations in 0.01 s [@dai2018sds, Table
1]) and would let the tool *show* the proven optimum and the heuristic's gap, a pedagogical use no production tool
offers.

### 2.7 Measured: Silinx HLS against an exact scheduler (#6625)

Phase 4 of the research line built an exact reference for Silinx's own scheduler and measured the distance. Two
integer linear programs solve the problems the HLS solves, with its rules as constraints rather than its order of
choices: a state's operations (`core/c-ilp-chain.js`, the problem of `core/c-schedule.js`: operations chained within
the period less its uncertainty, one longer than the period alone, the multiplier blocks a cycle, the operands held a
cycle before a shared block's multiplication when the HLS holds them) and a pipelined loop's iteration
(`core/c-ilp-modulo.js`, the problem of `core/c-pipe-sched.js`: the memories' and streams' ports modulo the II, the
order of a memory's accesses, the variables' recurrences, the inter-iteration memory dependences, the exit and its
squash). Chaining is written as the SDC's pairs of operations whose longest path does not fit [@cong2006sdc]. For a
state the program gives the least latency and, at the heuristic's latency, the fewest registers' bits (a value read in
a later cycle held in a register of its width) and the fewest multiplications a cycle; for a pipeline, the least II and
then the fewest stages. The schedulers report what they scheduled to an optional observer that changes nothing they
make, and `scripts/hls-ilp-compare.mjs` runs the comparison.

*Fidelity.* The model is checked both ways: every schedule the heuristic made is a solution of the program (on every
state and on every pipeline the solver could decide: no mismatch), and with no limit of blocks the heuristic's cycle of
every operation equals the program's earliest one (chaining as soon as possible is latency-optimal when nothing else
binds). The unit tests compare the optima with hand-computed ones and with every schedule of small random graphs.

*Instances.* Six classic kernels written in C (`test/hls-ilp/`: HAL's diffeq [@paulin1989fds] as a state machine and
pipelined, an 8-tap FIR unrolled, a 16-tap FIR and a biquad pipelined over memories, Horner's rule), the C of the
examples and test designs, and the 73 designs of the HLS corpus (AMD's Vitis HLS introductory examples), at 10 ns and
5 ns, with no limit of multiplier blocks, one and two: 62 to 63 designs that have a state machine or a pipeline, 239 to
240 states (16 to 28 of more than one cycle decided) and 45 to 49 pipelines per configuration. The solver was HiGHS
[@huangfu2018highs] in WebAssembly, 60 s a program; it decided every program but two (with one block at 10 ns, the
registers' bits of the 8-tap FIR's 191 operations and the least latency of Horner's 144, where it stopped at 36 cycles
against the heuristic's 42), left out of the sums below. Our own branch and bound (`core/c-ilp-bb.js`, which the unit
tests use) decides 9 to 11 programs fewer at 50,000 branches, the largest states' bits and three pipelines of 53 to 6277
operations.

| clock | blocks | latency (heuristic / optimum) | registers' bits | before #6996 | blocks a cycle | II | depth at the same II |
|---|---|---|---|---|---|---|---|
| 10 ns | no limit | 73 / 73 | 5864 / 5232 (+12 %) | 8577 / 5232 (+64 %) | 65 / 59 | 121 / 121 | 336 / 336 |
| 10 ns | 1 | 70 / 70 | 2993 / 2821 (+6 %) | 3294 / 1945 (+69 %) | 6 / 6 | 121 / 121 | 336 / 336 |
| 10 ns | 2 | 98 / 92 | 5552 / 5192 (+7 %) | 6537 / 5192 (+26 %) | 16 / 15 | 121 / 121 | 336 / 336 |
| 5 ns | no limit | 164 / 164 | 11774 / 11425 (+3 %) | 18892 / 11425 (+65 %) | 67 / 62 | 138 / 138 | 571 / 571 |
| 5 ns | 1 | 255 / 249 | 12998 / 12746 (+2 %) | 20050 / 12746 (+57 %) | 9 / 9 | 138 / 138 | 571 / 571 |
| 5 ns | 2 | 206 / 200 | 12958 / 12678 (+2 %) | 20050 / 12678 (+58 %) | 17 / 17 | 138 / 138 | 571 / 571 |

(Sums over the states of more than one cycle and the pipelines the solver decided; latency in cycles. Measured again
after #6996 with `scripts/hls-ilp-compare.mjs`: the before column is that run on the code before it; at 10 ns with one
block the 8-tap FIR's state, decided after it and not before, is in the sums after only. The latency at 5 ns with one
block after #6998.)

What the numbers say:

1. **With no limit of blocks, latency, II and depth are optimal**: Silinx's schedules are as short as any schedule of
   the same operations can be, and its pipelines start an iteration as often and drain in as few stages, at every clock
   and limit. This matches §2.4.1 and §2.4.2: on real programs at default settings resources rarely bind, and the gap in
   time is nil.
2. **The latency gap is where the blocks bind.** With one or two multiplier blocks, two states take longer than they
   need: Horner's rule (its 32-bit multiplications each four 18 × 18 ones, their operands held for the shared block)
   takes 28 cycles where 22 suffice at 10 ns with two blocks, 56 where 50 do at 5 ns with one, 42 where 36 do with two
   (and 42 where at most 36 do at 10 ns with one); a fixed-point state of 25 operations (`cpp_ap_fixed`) 6 where 5 do at
   5 ns with one. The heuristic gives the blocks to the multiplications in the graph's order, not to those on the longest
   path. A hand-made case of the same kind (`test/c-ilp.test.js`) takes 4 cycles for an optimum of 3. Fixed where the
   order was the cause (#6998, `core/c-schedule.js`'s `listStages`): with a limit of blocks, a state is scheduled cycle by cycle,
   and when more multiplications are ready than the cycle has blocks, those with the longest path to the end of the
   state take them: `cpp_ap_fixed` now takes 5 cycles, diffeq's iteration with one block at 10 ns 17 where it took 18,
   the hand-made case 3. Horner's gap is not the order's: its operands are held, and the model leaves out the
   multiplexers of the held operands' registers; a multiplication whose operands come late in their cycle waits a cycle
   more so that those multiplexers are within the clock, which the model does not ask. Without that cycle Horner's
   schedules reach the model's optimum, their paths over the clock.
3. **The gap is in area: registers.** At the same latency, the heuristic held 26 % to 69 % more bits in registers than
   needed. It placed every operation in its earliest cycle, so a value computed early waited in a register for a later
   reader (or for the state's last cycle); an operation with slack placed later, next to its reader, needs none. The
   largest gaps were where wide values are computed early: `double_mul_pow2` (386 bits held where 205 suffice at 10 ns),
   `loop_imperfect` (311 / 170), a manual burst kernel at 5 ns (238 / 72), the template-function states (36 / 2), and the
   kernels with a shared block (the 8-tap FIR 4096 / 3200 at 5 ns, Horner's 3200 / 2416). Fixed (#6996,
   `core/c-schedule-late.js`): after the as-soon-as-possible pass, each operation is moved, from the last one back, to
   the latest cycle its readers and the cycle's path allow when no more bits are then held. The gap is now 2 % to 12 %
   (`double_mul_pow2` 227 / 205, `loop_imperfect` 178 / 170, the burst kernel 76 / 72, the template-function states 32 /
   2, Horner's 1142 / 1124 at 10 ns), the latency, II and depth unchanged but one state shorter: the 8-tap FIR with one
   block at 10 ns, 34 cycles where 35 were, its path through the shared block's multiplexers within the clock once its
   operations are placed late, its operands then not held.
4. **And in multiplier blocks.** Without a limit, placing every multiplication as soon as possible puts more of them in
   one cycle than the latency needs: diffeq's iteration uses 8 blocks in one cycle where 4 give the same 5 cycles,
   `loop_imperfect` 4 where 2 do, `arbitrary_precision_casting` 9 where 8 do (65 against 59 over the states at 10 ns).
   This is the model's count, not the device's: with no limit, core/c-bind.js shares a unit only where its multiplexers
   fit the period, and no state of these sources has that room, so each multiplication keeps its own block. A pass that
   spread the multiplications to the optimum count a cycle (#6997, closed) left the device's blocks at 2138, as they
   were, over all the sources at both clocks.
5. **A report's reason.** The biquad's II of 2 was blamed on `x1` ("the next iteration reads 'x1' before this one has
   written it"), but freeing `x1`'s recurrence leaves the II at 2 while freeing `y1`'s brings it to 1: the binding
   recurrence is the feedback through `y1`. Fixed (#6999): the warning names, of the variables read too early at the II
   below the one made, the first whose recurrence alone still keeps that II from being made, `y1`.

Limits of the measurement: the registers' bits are the model's (a value held once, at its width; the HLS's narrowing of
an extended value and the binder's operand registers are not counted), and the multiplications a cycle are those of the
state's own schedule (not the blocks after binding). The issues
the gaps suggest are #6996 (registers), #6997 (blocks), #6998 (the block's order) and #6999 (the report's reason).

## 3. Logic synthesis and technology mapping: how far from optimal?

> **How to read the sources.** Every figure cites its source with a page (p.) or table, taken from the full text fetched in this session (author copies, arXiv, open-access proceedings; see Appendix A). Three kinds of source are marked differently:
> - **(abstract)**: only the abstract or an index record could be read.
> - **(as cited in X)**: a claim known only through another paper that cites it.
> - **[unverified]**: still to be checked against a source. No figure in this section carries this tag any more; tags stay only on bibliographic details named in the method file.
>
> Page numbers are PDF pages of the fetched copy. For journal papers read from an author copy, that copy's pages are given.

### 3.1 Problem and complexity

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

### 3.2 Taxonomy

#### 3.2.1 Exact methods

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

#### 3.2.2 Heuristic methods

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

#### 3.2.3 Recipe and sequence selection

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

### 3.3 Comparison table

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

### 3.4 What is known about optimality gaps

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

### 3.5 Open problems

1. **No lower bounds on realistic designs.** All proven bounds in the table are local: depth on a fixed structure, small windows, 4–5-input databases, or constructed suites. A scalable lower bound on LUT count (LP or SAT relaxations over choice networks) would turn "best known" into "gap ≤ x%". Counting bounds (#7478) already prove two EPFL records optimal (adder, ctrl) and dec's within 3%, but sit 2.8–7.6× below LEKO's known optima.
2. **LEKU's structural gap is still open.** The rerun above (2026) shows the 2007 gaps on current tools: 2–3% on LEKO at best, 1.2× on LEKU-CB, and 4.6× on LEKU-CD' only by collapsing, 150× or more by rewriting. No flow finds the bound. Choosing collapsing or rewriting per group of cones (#6624) gains up to 19% on EPFL circuits where neither whole flow fits, but leaves the gap to exact resynthesis (1.0–5.4× on the EPFL suite) and LEKU-CB's (1.34×) open; exact resynthesis of windows of up to 4 LUTs (#7336) gains 0–7.5% and leaves it open too.
3. **Exact synthesis is limited to small windows.** It is practical up to about 5–6 inputs and for 2-input gates [@haaswijk2020sat; @amaru2017enabling]. Native K-LUT and carry-chain exact encodings, and their use at scale, are only beginning (eSLIM's partitioning, p. 1) [@reichl2024eslim]. On mapped netlists, 4-LUT windows are already locally optimal after `&satlut` (#7336). Windows of 6 LUTs and 10 inputs with don't-cares (#8180) gain a little more on some circuits and less on others, their searches being slower. Rebuilding a function from its truth table (#9250) takes 28–39% off two small EPFL circuits, but does not reach beyond 16 inputs. The remaining gain lies in much larger windows, where the encodings above stop scaling.
4. **Delay and routing gaps are unmeasured.** Ling et al. excluded timing (p. 427) [@ling2005optimality]. The exact-delay result covers gate delay without interconnect [@amaru2017enabling]. WireMap shows that mapping choices change wirelength by 8.5% (p. 1) [@jang2009wiremap], but no study bounds the delay gap after place and route.
5. **No common reference for recipe search.** Learned and bandit methods report against different baselines (`resyn2`, expert scripts, default flows) on different suites [@hosny2020drills; @grosnit2022boils; @neto2023flowtune]. There is no "optimal recipe" reference for any benchmark.
6. **FPGA primitives are missing from optimality studies.** LEKO and LEKU target plain 4-LUTs (pp. 231, 236) [@cong2007optimality]. Carry chains, fracturable LUTs and DSPs are absent from every optimality study in the corpus searched (Appendix A).

### 3.6 Where Silinx fits

Silinx's open flow (Yosys WASM, ABC LUT mapping, then pack, place and route) uses exactly the heuristic stack above: ABC rewriting, priority-cut mapping with area recovery, and a fixed script [@yosyshq2026yosys; @mishchenko2007priority]. Its target, the Spartan-3E LUT4, matches the K=4 of LEKO/LEKU (pp. 231, 236) [@cong2007optimality]. That makes two cheap, rigorous measurements possible:

- **The mapping gap.** Measured (§3.4): Silinx's scripts are 6–23% above LEKO's optima, where `&satlut` reaches 3% on the G5 family; that is the slack a SAT area-recovery pass could take.
- **Local slack on the course examples.** Measured (§3.4, #9250): eSLIM-style exact resynthesis [@reichl2024eslim] and decomposition in 4-LUTs take 1.1% off the twelve examples, often at the cost of logic levels.

The existing comparison with XST measures a gap against a commercial flow, not against an optimum.

## 4. Packing, clustering and placement: how far from optimal?

> Verification convention. A number followed by a page or table reference was read in a fetched copy of the source during this review. Numbers marked **[unverified]** come from secondary sources or abstracts only and must be checked before publication. The list of sources not read in full is in Appendix A.

### 4.1 Problem and complexity

FPGA physical synthesis after technology mapping has three stages that are usually solved one after the other:

1. **Packing (clustering).** LUTs, flip-flops, carry chains and other primitives are grouped into the device's logic blocks (a Spartan-3E slice or CLB, a 7-series SLICEL/SLICEM, an UltraScale CLB with its 8 LUT6 and 16 FFs). The groups must respect the block's legality rules: shared control sets (clock, clock enable, set/reset), the input-pin limit, carry-chain order and the internal connectivity of the block. The goal is to minimise the number of blocks and the number of nets that cross block boundaries, which are the nets the router must carry.
2. **Placement.** Each block (and each RAM, DSP, I/O and clock primitive) is assigned to a site of the matching type on a discrete, heterogeneous grid. The objective is a proxy of the routing cost (half-perimeter wirelength, HPWL, or a bounding-box cost with a fanout correction) combined with a timing cost (criticality-weighted delays) and, in modern flows, a congestion or routability term.
3. **Routing** then realises the nets on the fixed graph of wires and switches. It is covered in another section; here it matters as the stage that decides whether a placement was good.

**Complexity.** Placement with any of the usual objectives contains the quadratic assignment problem and the minimum linear arrangement problem as special cases, so it is NP-hard, and minimum linear arrangement is hard to approximate within the known techniques [@garey1979computers]. Packing contains bin packing with side constraints and is also NP-hard. FPGA placement adds two features that ASIC placement does not have: the sites are discrete and typed (a DSP can only go on a DSP column), and the wire delay is a step function of the routing resources used (a direct connection, a single, a double, a hex, a long line), not a smooth function of distance. The second point makes the true objective (the critical-path delay after routing) non-convex and only weakly correlated with HPWL for short connections.

**The circular dependency** (placement needs routed delays; the review's introduction and the routing section discuss it) is broken in every production flow by estimates: a delay table indexed by distance (VPR's `delta` lookup [@betz1997vpr; @marquardt2000timing]), net criticalities recomputed every few iterations, and physical synthesis after placement. Convergence is empirical.

### 4.2 Taxonomy

| Family | Principle | Representative works |
|---|---|---|
| Packing, bottom-up | Seed a cluster, absorb the most attractive neighbours | VPack/T-VPack [@marquardt1999using], RPack [@bozorgzadeh2001rpack], AAPack [@luu2011vpr5], VTR 8 packer [@murray2020vtr] |
| Packing, top-down / partitioning | Min-cut partitioning into block-sized parts | PPack, HDPack, multilevel partitioning |
| Packing, physical (placement-aware) | Pack using a global placement, or re-pack after placement | UTPlaceF's packing [@li2017utplacef], RippleFPGA's packing [@chen2018ripplefpgatcad], elfPlace (packing-free direct placement) [@li2019elfplace] |
| Placement, simulated annealing | Swap/move, cost = WL + timing; adaptive temperature and range | VPR [@betz1997vpr], T-VPlace [@marquardt2000timing], VTR [@rose2012vtr; @murray2020vtr], nextpnr `sa` [@shah2019nextpnr] |
| Placement, analytical (quadratic) | Minimise squared-WL with anchors that spread cells | SimPL [@kim2010simpl], Kraftwerk2 [@spindler2008kraftwerk2], HeAP [@gort2012heap], RippleFPGA [@pui2016ripplefpga], GPlace [@pattison2016gplace], AMF-Placer [@liang2021amfplacer; @liang2024amfplacer2], nextpnr `heap` |
| Placement, analytical (nonlinear / electrostatic) | Smooth WL (LSE, WA) + density penalty (ePlace field) solved by Nesterov | ePlace [@lu2015eplace], RePlAce [@cheng2019replace], DREAMPlace [@lin2019dreamplace], NTUplace3 [@chen2008ntuplace3] (ASIC); UTPlaceF 2.0 [@li2018utplacef2], elfPlace [@li2019elfplace], DREAMPlaceFPGA [@rajarathnam2022dreamplacefpga], OpenPARF [@wang2023openparf], nextpnr `static` |
| Placement, partitioning | Recursive min-cut with terminal propagation | early FPGA placers; Capo/Dragon in ASIC [@chang2003optimality] |
| Exact / windowed | ILP, SAT, SMT, branch-and-bound on a small window or a small instance | detailed placement by ILP or matching [@pui2016ripplefpga; @li2017utplacef], I/O and clock-region assignment |
| Learning-based | RL for macro placement, congestion predictors, learned move selection | [@mirhoseini2021graph], Learn to Place [@elgammal2020learn], RLPlace [@elgammal2022rlplace], [@szentimrey2020machine] |
| Commercial | Analytical global placement + SA/ILP-like refinement; physical synthesis loops | Vivado [@amd2024ug904], Quartus [unverified; no published algorithm read] |

#### 4.2.1 Simulated annealing

VPR's placer [@betz1997vpr] is the reference academic engine since 1997. Its cost is a bounding-box wirelength with a fanout correction `q(n)` and, in T-VPlace [@marquardt2000timing], a timing term weighted by a tradeoff parameter and by connection criticality raised to an exponent. The annealing schedule adapts the temperature to the acceptance rate and shrinks the move range so that about 44% of moves are accepted [unverified exact value]. Annealing has a theoretical guarantee of convergence to a global optimum only with a logarithmic schedule, which no practical placer uses; in practice it is a robust local search whose quality is limited by run time. RLPlace [@elgammal2022rlplace] added directed moves and RL-based move selection to VPR's annealer: on Titan23 it reduces CPU time 2.5x at quality comparable to VTR 8, or improves wirelength by 8% (high CPU budget) to 26% (low budget) at equal CPU time [@elgammal2022rlplace, p. 2532].

#### 4.2.2 Analytical placement

HeAP [@gort2012heap] adapted SimPL-style quadratic placement to heterogeneous FPGAs: the solver alternates a quadratic wirelength minimisation (lower-bound placement) with a legaliser that spreads each resource type separately (upper-bound placement), and anchors link the two; the gap between the two closes as iterations proceed. HeAP's abstract, as quoted by AMF-Placer 2.0 [@liang2024amfplacer2, p.1, Sec. I], reports a 7.4x run-time advantage and 6% better placement quality than VPR 5.0's annealer, and post-routed quality close to Quartus II on Cyclone II (search summary of the original; full text unreachable). nextpnr implements HeAP as its `heap` placer, followed by an annealing refinement in the same framework [@shah2019nextpnr].

The ISPD 2016 and 2017 FPGA placement contests [@yang2016routability; @yang2017clock], with the ASIC ISPD 2005/2006 contests [@nam2006ispd] as their model, on Xilinx UltraScale benchmarks with Vivado as the router and judge, set the modern baselines: UTPlaceF [@li2017utplacef], RippleFPGA [@pui2016ripplefpga; @chen2018ripplefpgatcad], GPlace [@pattison2016gplace] and NTUfplace. UTPlaceF 2.0 [@li2018utplacef2] added clock-region constraints (ISPD 2017). elfPlace [@li2019elfplace] carried the ePlace/RePlAce electrostatic formulation to FPGAs and placed LUTs and FFs directly, without a packing step before global placement.

elfPlace reports routed-wirelength reductions on ISPD 2016 of 13.6% vs UTPlaceF, 11.3% vs RippleFPGA, 8.9% vs GPlace3.0 and 7.1% vs UTPlaceF-DL, with competitive run time [@li2019elfplace, p. 1]. DREAMPlaceFPGA [@rajarathnam2022dreamplacefpga] re-implemented elfPlace in a deep-learning toolkit for GPU execution; on the ISPD 2016 suite elfPlace-CPU's and elfPlace-GPU's routed wirelengths are 0.997 of DREAMPlaceFPGA's (so DREAMPlaceFPGA is 0.3% longer), with global placement 5.35x and overall placement 1.82x faster than 8-thread elfPlace-CPU [@rajarathnam2022dreamplacefpga, p. 6, Table II]. DREAMPlaceFPGA-MP [@rajarathnam2023dreamplacefpgamp] extended it to macros with cascade shapes and region constraints for the MLCAD 2023 contest, reporting overall contest scores 5.3%, 42.6% and 42.8% lower than the top three contestants on the 140 public benchmarks, and 6.32% lower HPWL and 11.1% (CPU) / 19.6% (GPU) lower placement run time than Vivado (p.2, contributions list). OpenPARF [@wang2023openparf] reports on ISPD 2016 routed-wirelength reductions of 12.7% and 0.4% against its two baselines with up to 2.77x placement speedup, and on ISPD 2017 a 12.8% reduction and 2.251x speedup against RippleFPGA (Sec. IV-A, Tables I–II). AMF-Placer [@liang2021amfplacer] targets mixed-size designs (macros, IP black boxes) on a VU095 and reports 20.4–89.3% HPWL improvement and 8.0–84.2% run-time reduction against its own baseline configuration (Sec. IV, Table II); AMF-Placer 2.0 [@liang2024amfplacer2] adds timing and reaches critical-path delays only 2.3% and 0.69% above Vivado 2020.2 and 2021.2 on average, with 7.0% and 11.5% shorter placement run time (abstract, p.1).

#### 4.2.3 Timing-driven placement

Timing enters placement in three ways: net or connection weighting (criticality-based, as in T-VPlace and elfPlace's timing version), path-based or Lagrangian formulations, and post-placement critical-path optimisation. Lagrangian and path-based formulations are surveyed in [@pan2008timing]; for FPGAs, AMF-Placer 2.0 [@liang2024amfplacer2] uses a TNS/WNS-aware quadratic placement driven by a regression timing model whose predicted critical-path delay has 8.59% mean error against Vivado's post-route value (Sec. IV), and nextpnr's `heap` multiplies net weights by `(1+10·crit²)`, and the MLCAD 2023 contest and recent GPU placers integrate a static timing engine into the gradient loop [@rajarathnam2023dreamplacefpgamp]. Physical synthesis (logic duplication [@schabas2003duplication], placement-driven re-mapping [@lin2003placement], retiming during placement [@cong2003multilevel]) is the complement; Vivado's `phys_opt_design` is its commercial form [@amd2024ug904].

#### 4.2.4 Exact and windowed methods

Exact methods appear only where the instance is small:

- **Detailed placement windows.** Matching-based and ILP-based reassignment of a few cells inside a window (independent-set matching, chain moves), used by RippleFPGA and UTPlaceF's detailed placers [@pui2016ripplefpga; @li2017utplacef].
- **Legalisation as min-cost flow or dynamic programming**, near-optimal for displacement [@brenner2004almost].
- **I/O and clock-region assignment** as ILP or min-cost flow (UTPlaceF 2.0's clock-region assignment [@li2018utplacef2]).
- **Optimal end-case placers** (branch-and-bound on a few cells) inside min-cut placement [@caldwell1999optimal].
- **SAT formulations** have been used for FPGA detailed routing [@mukherjee2010sat]; a complete exact FPGA placement of a realistic design was not found.

No work in the corpus searched (Appendix A) has placed a complete realistic FPGA design to proven optimality.

### 4.3 Comparison table

| Work | Year | Problem | Method | Instance sizes | Baseline | Reported gap / QoR | Artifacts |
|---|---|---|---|---|---|---|---|
| VPR [@betz1997vpr] | 1997 | Pack + place + route | SA, bounding-box cost | MCNC (up to 8383 logic blocks, Table 5) | prior academic tools | 10% fewer tracks than the next-best router on Altor placements (Table 2) | open (VTR) |
| T-VPlace [@marquardt2000timing] | 2000 | Timing-driven place | SA + criticality | MCNC | VPR WL-only | +42% post-route speed on 20 MCNC circuits at +5% minimum channel width (p. 203) | open |
| PEKO [@chang2003optimality] | 2003 | ASIC std-cell place (WL) | constructed instances with known optimum | 10K–2M modules | optimum | Dragon/Capo/mPL/commercial 1.46–2.38x optimal on average, 1.66–2.53x worst; +4–25% per 10x size (p. 621; Tables 3–6, pp. 625–626) | benchmarks published |
| PEKO TCAD [@chang2004optimality] | 2004 | same, + mPG, + PEKU (known upper bounds) | same | same | optimum; PEKU: constructed upper bound | 1.43–2.12x optimal on average, 1.59–2.40x worst; +9–17% per 10x size; PEKU 1.62–2.07x the upper bound on average, 1.75–2.18x worst [@chang2004optimality, p. 537] | - |
| T-PEKO [@cong2003timing] | 2003 | FPGA timing-driven place | constructed instances with known optimal delay under a simplified linear delay model | - | optimum (simplified model); for Virtex, constructed upper bounds | academic placers 10–18% above the model optimum on average (single longest path), 23–35% (>5 longest paths) [@cong2003timing, p. 472]; Xilinx PAR 8.3% above the constructed upper bounds before routing, 4.1% after, and sometimes better than them [@cong2003timing, p. 477] | - |
| HeAP [@gort2012heap] | 2012 | Heterogeneous place | quadratic + spreading | Cyclone II designs | VPR 5 SA, Quartus II | 7.4x faster, 6% better than SA (as quoted in [@liang2024amfplacer2] p.1); close to Quartus [unverified] | in nextpnr |
| Titan [@murray2013titan; @murray2015titan] | 2013/15 | Benchmarks | VPR vs Quartus II | Titan23 | Quartus II | FPL 2013: VPR ≥2.7x slower, 5.1x memory, 2.6x wire (p. 1); TRETS 2015: ≥2.8x slower, 6.2x memory, 2.2x wire, 1.5x critical path (abstract via search; host unreachable) [unverified] | open |
| ISPD 2016 contest [@yang2016routability] | 2016 | UltraScale place | contest | 300K–450K LUTs, 22–31% FF (Table 1, p. 144) | Vivado routed WL | winners within a few % of each other [unverified] | benchmarks |
| ISPD 2017 contest [@yang2017clock] | 2017 | + clock regions | contest | 215K–456K LUTs, up to 57 clocks (Table, p. 162) | Vivado | [unverified] | benchmarks |
| RippleFPGA [@pui2016ripplefpga] | 2016 | UltraScale place | quadratic + packing + matching DP | ISPD 2016 | contest winners | routable on all ISPD 2016 designs, compared with the winners (p. 1; Table 4); its own contest rank not stated | binary |
| UTPlaceF [@li2017utplacef] | 2017 | UltraScale place | quadratic + physical packing | ISPD 2016 | contest top 3 | 3.3%, 7.7%, 28.3% better routed WL than the top 3 winners (p. 1) | binary |
| UTPlaceF 2.0 [@li2018utplacef2] | 2018 | Clock-aware place | nonlinear + clock ILP/flow | ISPD 2017 | contest | 1st ISPD 2017; 4.0% / 10.0% better routed WL than 2nd / 3rd (abstract, p. 42:1) | - |
| GPlace [@pattison2016gplace] | 2016 | UltraScale place | analytical | ISPD 2016 | contest | GPlace-pack 3rd at ISPD 2016; GPlace-flat 22.5% better WL than GPlace-pack (abstract, p. 1) | - |
| elfPlace [@li2019elfplace] | 2019/20 | Place (no pre-pack) | electrostatic, augmented Lagrangian | ISPD 2016 | UTPlaceF, RippleFPGA | 13.6% / 11.3% / 8.9% / 7.1% routed WL better (p. 1) | open |
| DREAMPlaceFPGA [@rajarathnam2022dreamplacefpga] | 2022 | Place on GPU | elfPlace in DL toolkit | ISPD 2016 | elfPlace-CPU | routed WL +0.3% (elfPlace 0.997x); GP 5.35x, overall 1.82x faster than 8-thread elfPlace-CPU (p. 6, Table II) | open |
| DREAMPlaceFPGA-MP [@rajarathnam2023dreamplacefpgamp] | 2023 | Macro place | GPU, cascade legaliser | MLCAD 2023 (140 designs) | Vivado, contest | -6.32% HPWL vs Vivado; scores -5.3/-42.6/-42.8% vs top 3 (p.2) | open |
| OpenPARF [@wang2023openparf] | 2023 | Place + route | GPU nonlinear | ISPD 2016/17 + industrial | elfPlace-like | -12.7%/-0.4% routed WL, ≤2.77x (ISPD16); -12.8%, 2.25x vs RippleFPGA (ISPD17) (Tables I–II) | open |
| nextpnr [@shah2019nextpnr] | 2019– | Place (iCE40/ECP5/Nexus/Himbächel) | `sa`, `heap` (default), `static` | - | - | no published gap (source read, Sec. 5) | open |
| AMF-Placer [@liang2021amfplacer] | 2021 | Mixed-size place | analytical + SA init | VU095, 7 designs | own baseline | HPWL -20.4–89.3%, time -8.0–84.2% (Table II) | open |
| AMF-Placer 2.0 [@liang2024amfplacer2] | 2024 | Timing-driven mixed-size | quadratic, regression timing model | UltraScale designs | Vivado 2020.2/2021.2 | CPD +2.3% / +0.69% vs Vivado (p.1) | open |
| MLCAD 2023 [@bustany2023mlcad] | 2023 | FPGA macro place | contest | 140 public designs | Vivado routing | contest scores | benchmarks |
| VTR 8 [@murray2020vtr] | 2020 | Full flow | SA + improved packer, router | VTR, Titan | VTR 7 | -15% min channel width, -41% WL, -12% critical path, 5.3x faster, 3.3x less memory (p. 9:1) | open |
| RLPlace [@elgammal2022rlplace] | 2021 | SA move selection | RL agent | VTR, Titan | VTR 8 | 2.5x less CPU at equal QoR; 8–26% WL at equal CPU, Titan23 (p. 2532) | open |
| Circuit Training [@mirhoseini2021graph] | 2021 | ASIC macro place | RL | TPU blocks | human, RePlAce | under 6 h, "superior or comparable" to humans (p. 207); contested, see [@cheng2023assessment] | open |
| AI placement assessment [@cheng2023assessment] | 2023 | ASIC macro | re-evaluation | public designs | SA, RePlAce, commercial | SA better proxy cost than Circuit Training on 17/17 ICCAD04 and 4/6 modern testcases (Table 6 p. 164; p. 165) | open |

### 4.4 What is known about optimality gaps

**ASIC, with known optima.** The only rigorous measurement of placement suboptimality on realistic sizes is the PEKO family. Chang, Cong and Xie [@chang2003optimality] constructed netlists with a prescribed net-degree distribution matched to real circuits and a provably optimal HPWL; three academic placers and one commercial placer gave wirelengths 1.46–2.38 times the optimum on average and 1.66–2.53 times in the worst cases, with quality deteriorating by a further 4–25% when the size grew tenfold (p. 621; Tables 3–6, pp. 625–626). PEKU relaxed the construction so that some nets are non-local and only an upper bound on the optimum is known; on it the placers (Dragon, Capo, mPL, mPG and Cadence's QPlace) gave 1.62–2.07 times the upper bound on average and 1.75–2.18 times in the worst case [@chang2004optimality, p. 537]. The survey of Cong et al. [@cong2005large] discusses these results and later placers; the gap did not stay at 2×: Cong and Minkovich report that within three years the PEKO gap "was reduced to roughly 20% on average", and that the best result on the ISPD04 IBM benchmarks was 24%, by mPL [@cong2007optimality, p. 231]. PEKO instances are known to be unrepresentative (all optimal nets are local), so a small PEKO gap does not imply a small gap on real circuits. The timing analogue, T-PEKO [@cong2003timing], is FPGA-specific: on constructed instances whose delay is optimal under a simplified linear delay model, the academic timing-driven placers were on average 10–18% above the optimum with one longest path (34–53% in the worst case) and 23–35% above it with more than five (41–48% worst) [@cong2003timing, p. 472]. On Virtex the delay model is not exact, so the constructed solutions are only upper bounds: Xilinx PAR was 8.3% above them before routing and 4.1% after, and in some cases better than them [@cong2003timing, p. 477, Sec. 3]. It is the only FPGA measurement against a known optimum that this review found, and that optimum holds only under its delay model.

Earlier and parallel ASIC studies took other routes to the same question: Hagen, Huang and Kahng quantified the suboptimality of VLSI layout heuristics [@hagen1995quantified]; Cong, Romesis and Xie studied the optimality, scalability and stability of partitioning as well as placement algorithms [@cong2003optimality]; and Kahng and Reda evaluated placer suboptimality through zero-change netlist transformations [@kahng2005evaluation] (all three [unverified]: no abstract or full text could be retrieved; titles and venues checked on Crossref).

**FPGA, no known optima.** Apart from T-PEKO, no FPGA benchmark with a provable wirelength or routed optimum on realistic sizes was found. FPGA gaps are reported **relative to other tools**:
- open vs commercial: Titan [@murray2013titan] measured VPR against Quartus on large designs and found VPR at least 2.7x slower, with 5.1x more memory and 2.6x more wire (p. 1); VTR 8 narrowed them, "competitive in run-time and reasonable in optimization quality" (p. 9:3) [@murray2020vtr];
- academic analytical placers vs each other on ISPD 2016: a spread of 7–14% routed wirelength between the 2016 contest placers and elfPlace/DREAMPlaceFPGA [@li2019elfplace, p. 1; @rajarathnam2022dreamplacefpga, p. 6, Table II];
- academic vs Vivado: 6.32% lower HPWL on MLCAD 2023 [@rajarathnam2023dreamplacefpgamp], and critical paths within 0.69–2.3% of Vivado [@liang2024amfplacer2].

The spread between the best tools is a lower bound on how suboptimal the worse ones are, not an upper bound on how far the best is from optimal. Given PEKO's 46–138% average gaps for the 2003 ASIC placers, reduced to roughly 20% within three years [@cong2007optimality, p. 231], and the improvements of 7–14% between successive FPGA placers above, a residual gap of tens of percent on HPWL is plausible but **unmeasured**.

**Lower bounds.** Known lower bounds are weak: the sum over nets of the minimum bounding box of a net of that degree on the grid (zero-area relaxation), spectral and quadratic-programming relaxations, and the lower-bound placement of HeAP/SimPL itself (an unconstrained quadratic optimum, which ignores overlap and is far below any legal placement). For delay, the logic depth times the minimum per-level delay gives a bound that is typically far from achieved. Bounds tight enough to certify a heuristic within a few percent exist only for small windows.

**Packing.** Packing gaps are measured only through their downstream effect (routed wirelength and channel width in VPR). Placement-aware re-packing reduces routed wirelength by several percent [unverified], which shows that conventional packing before placement leaves measurable QoR on the table; elfPlace's direct LUT/FF placement is the strongest evidence.

**Convergence of the placement–timing–routing loop.** The loop's behaviour is studied empirically: criticality updates every few annealing temperatures (T-VPlace), timing weights rescaled between analytical iterations, and post-route re-placement in Vivado's physical optimisation [@amd2024ug904]. Oscillation (nets alternately critical and non-critical) is damped by criticality exponents and history weights. There is no published proof that these iterations converge, nor a measured bound on the distance between the fixed point and the optimal timing. T-PEKO [@cong2003timing] also measured stability, with the gap growing as more paths are near-critical (p. 472). Pan, Halpin and Ren's survey [@pan2008timing] classifies timing-driven placement into net-based (net weighting, net constraints) and path-based (mathematical programming) approaches and notes that shortening critical nets can make other paths critical (Sec. 1), which is exactly the oscillation the loop must damp.

**Variance.** SA results depend on the seed; VPR's critical path varies by a few percent between seeds [unverified], which is the same order as the claimed improvements of many papers, so single-seed comparisons are weak evidence. Kahng and Mantik measured this inherent noise of EDA tools [@kahng2002measurement] [unverified]; the verified figure is Rubin and DeHon's 17–110% critical-path spread for routing [@rubin2011timing, p. 173].

### 4.5 nextpnr's placers (read from the source, `master`, 2026-11-28)

nextpnr [@shah2019nextpnr] selects a placer with `--placer`; the choice is declared per architecture (`defaultPlacer`, `availablePlacers` in each `arch.cc`). iCE40, ECP5, Nexus and Himbächel (the generic "viaduct-like" back end used for Gowin and newer families) offer `sa`, `heap` and `static`, with `heap` as the default; MachXO2 and the generic architecture offer `sa` and `heap` (`ice40/arch.cc` l.1349–1351, `ecp5/arch.cc` l.1347–1349, `himbaechel/arch.cc` l.412–414, `nexus/arch.cc` l.1254–1256, `machxo2/arch.cc` l.871–873, `generic/arch.cc` l.752–754).

- **`sa`** (`common/place/placer1.cc`): a "simulated annealing implementation based on arachne-pnr" (header comment), with a bounding-box wirelength and a timing cost; command-line options expose the start temperature and the constraint weight (`common/kernel/command.cc` l.352–353).
- **`heap`** (`common/place/placer_heap.cc`, 2,215 lines): cites HeAP [@gort2012heap] and SimPL [@kim2010simpl] in its header. The header lists the departures from HeAP: it places BELs rather than CLBs, so a strict legalisation pass follows HeAP's coarse "spreading"; and it is made timing-driven by multiplying the bound-to-bound net-model weights by `(1 + 10·crit²)`. Defaults exposed on the command line: alpha 0.1, maximum density (beta) 0.9, criticality exponent 2, timing weight 10, and control-set awareness (`command.cc` l.374–384). After `heap`, the architectures run SA refinement (`placer1`) and a parallel detailed refinement (`parallel_refine.cc`).
- **`static`** (`common/place/placer_static.cc`, 1,814 lines): an electrostatic placer in the ePlace [@lu2015eplace] / elfPlace [@li2019elfplace] family: density bins, an FFT-based solution of the potential (`density_fft`, `electro_phi`, `electro_fx/fy`, l.67–72) and a Nesterov step (`nesterov_a`, l.1029); its comment at l.350 notes that holes in the BEL grid (Xilinx INT/NULL tiles) make the FFT less accurate.

No published evaluation of the three against each other, against vendor placement on the same device, or against an optimum was found. For Silinx, whose placement runs through a nextpnr fork on Spartan-3E/6 and whose bitstreams are checked byte-for-byte against ISE, ISE's placement is the practical baseline, not an optimum.

**Measured on iCE40 (2026, this study, #6623).** Small designs were synthesised by Yosys (`synth_ice40`) and placed by nextpnr-ice40 (YoWASP 0.11, `heap` then refinement) on the HX1K; CP-SAT (OR-Tools 9.15) then placed them exactly, and nextpnr routed and timed each placement again (`--no-pack --no-place`; `scripts/exact-place.mjs`). Against the HPWL optimum proved by CP-SAT over the whole device, nextpnr's placement of an 8-bit counter is optimal (31), a 4-bit multiplier's is 2 % above it (138 against 135) and a 16-state FSM's 18 % above it (47 against 40); but the HPWL-optimal FSM routes 7 % slower than nextpnr's, so wirelength is the wrong objective for an absolute gap. The FSM's timing-optimal placement under a linear delay model routes at 279.3 MHz, against nextpnr's 280.1 MHz. A delay model calibrated on nextpnr's routed paths (a table of wire delay by the arc's dx and dy, the LUT's delay per input, the carry chain and the clock enable's and reset's own endpoints) predicts the routed critical path of five designs within 1.5 %. With it, windows of 3×3 tiles are re-placed exactly, one after another, until none improves (10 s each):

| Design | LCs | nextpnr | Exact windows | Gain | Run time |
|---|---|---|---|---|---|
| FSM (16 states) | 41 | 280.11 MHz | 280.11 MHz | 0 | 39 s |
| CRC-32 | 86 | 294.55 MHz | 294.55 MHz | 0 | 93 s |
| FIR (4 taps) | 98 | 118.16 MHz | 118.16 MHz | 0 | 98 s |
| 8×8 multiplier | 160 | 104.35 MHz | 110.57 MHz | +6.0 % | 314 s |
| clock-fpga (Silinx's example) | 409 | 106.41 MHz | 108.18 MHz | +1.7 % | 190 s |

Up to about 100 LCs no 3×3 window improves nextpnr's placement: it is locally optimal under the model, and the routed results agree. On the larger designs it is not: 1.7–6 % of frequency is left, within one seed's variance for the clock but not for the multiplier. These are local optima, so they bound nextpnr's gap from below only; the absolute gap of a whole-device timing-optimal placement remains open beyond 41 LCs.

**Windows on the critical path, route-verified (2026, this study, #7481).** Silinx's examples (`examples/`, elaborated by Silinx and written as Verilog for Yosys) were placed by nextpnr-ice40 with seeds 1–3; windows of 5×5 tiles centred on the tiles of the model's critical path were then re-placed exactly (10 s each), the path found again after every gain, for at most 20 rounds. Loops through carry chains, which made the model's arrival times diverge, are cut first. Every round's placement is routed and timed by nextpnr, and the fastest is kept, nextpnr's own when none beats it, so the result is never slower than nextpnr's. Each cell gives nextpnr's frequency (MHz), the last round's change and the route-verified change:

| Design | LCs | Seed 1 | Seed 2 | Seed 3 |
|---|---|---|---|---|
| traffic-fpga | 159 | 108.3 / +5.2 % / +5.2 % | 109.3 / +3.5 % / +3.5 % | 112.3 / +2.7 % / +2.7 % |
| blinky-fpga | 190 | 156.5 / 0 / 0 | 166.6 / −2.6 % / 0 | 166.2 / 0 / 0 |
| pong-fpga | 580 | failed | 87.7 / −10.5 % / 0 | failed |
| stopwatch-fpga | 893 | 95.1 / +0.4 % / +1.0 % | 90.8 / +0.3 % / +1.7 % | 94.8 / −0.4 % / 0 |
| clock-fpga | 381 | 121.8 / +1.8 % / +1.8 % | 138.8 / −8.7 % / 0 | failed |
| vga-fpga | 290 | 127.1 / 0 / 0 | 112.8 / +3.7 % / +3.7 % | 124.5 / −5.5 % / +2.0 % |
| isqrt-fpga | 149 | 139.2 / +5.4 % / +14.4 % | 153.2 / −4.2 % / 0 | 150.3 / +3.1 % / +3.1 % |
| uart-fpga | 246 | 110.5 / 0 / 0 | 110.5 / 0 / 0 | 110.5 / 0 / 0 |
| micro80-fpga | 739 | failed | 83.3 / −3.7 % / +1.9 % | 82.9 / +1.7 % / +1.7 % |
| lock-fpga | 292 | 106.3 / +8.6 % / +8.6 % | 115.4 / 0 / 0 | 108.7 / −3.8 % / 0 |

Of the 26 runs that finished, the windows' last placement is slower than nextpnr's in 8 (down to −10.5 %) and the mean change is −0.1 %: the model overestimates the routed delays of the larger designs (pong's critical path 17.6 ns against nextpnr's 10.8 ns), and a gain in the model is often a loss once routed. Verified by the router, 13 runs gain, none loses, and the mean gain is +2.0 % (up to +14.4 %), at most 6 minutes a run. Seed variance (up to 14 % between seeds for the clock) is larger than most gains. Four runs failed when OR-Tools 9.15 aborted inside CP-SAT (`absl::btree_map::at`, an uncaught C++ exception); the run then keeps nextpnr's placement.

**Windows and swaps against more seeds in the same time (2026, this study, #9521).** The comparison above gives nextpnr one seed; the fair baseline is as many seeds as fit in the time the search takes. Each way got 60 s on one core for each of eleven of Silinx's examples: seeds alone; ten seeds and then swaps on the critical path of the best (`scripts/critical-swaps.mjs`, `critical-swaps-families.mjs`); ten seeds and then the exact windows, from the best (iCE40 only: the delay model is the HX1K's). A way that ends early spends what is left on more seeds. A swap exchanges the places of two LUT and flip-flop pairs near the critical path, nextpnr routes and times the result, and it is kept if it is not slower: no solver. On the HX1K a try costs 30–45 % of a seed; on the ECP5 (LFE5U-85F) about half; on the Gowin (GW1NR-9C), whose nextpnr takes no placement back and is given each cell's place as an attribute instead, about 80 %. Three starts (seeds from 1, 101 and 201) for the seeds and the swaps, one for the windows. The mean gain (%) over the best of ten seeds, what Silinx's Speed keeps on designs of up to 2000 cells:

| Design | iCE40 seeds | iCE40 swaps | ECP5 seeds | ECP5 swaps | Gowin seeds | Gowin swaps |
|---|---|---|---|---|---|---|
| traffic-fpga | +1.5 | +1.5 | +2.9 | +0.9 | +3.6 | +3.3 |
| blinky-fpga | +8.0 | +9.6 | +4.7 | +2.9 | +2.0 | +2.0 |
| pong-fpga | +1.4 | +3.7 | +2.1 | +0.0 | +0.7 | +0.0 |
| stopwatch-fpga | +1.4 | +3.7 | +0.6 | +0.0 | +1.1 | +0.0 |
| clock-fpga | +4.9 | +1.7 | +3.1 | +0.0 | +6.3 | +4.9 |
| vga-fpga | +4.9 | +4.2 | +2.6 | +1.8 | +2.3 | +1.2 |
| isqrt-fpga | +2.1 | +2.1 | +7.2 | +8.7 | +2.8 | +2.8 |
| uart-fpga | +0.0 | +0.0 | +5.2 | +10.1 | +4.0 | +4.0 |
| micro80-fpga | +2.0 | +2.0 | +1.1 | +2.7 | +4.8 | +2.7 |
| lock-fpga | +3.4 | +2.9 | +4.0 | +3.9 | +6.5 | +5.1 |
| selftest-fpga | +0.0 | +0.0 | +7.4 | +5.6 | +0.0 | +0.0 |
| **Mean** | **+2.7** | **+2.9** | **+3.7** | **+3.3** | **+3.1** | **+2.4** |

Run by run against the seeds, the swaps are +0.2 % on the iCE40 (95 % interval ±0.8; faster in 9 runs, slower in 5, the same in 19), −0.4 % on the ECP5 (±1.1; 8, 14, 11) and −0.7 % on the Gowin (±0.5; 0, 11, 22). The exact windows are −0.5 % on the iCE40, faster in none of 11 runs and slower in 3. So neither beats the seeds within a minute, and the +2.0 % of #7481 is what a few more seeds give. The swaps do gain on the iCE40's pong and stopwatch (+3.7 % against the seeds' +1.4 %), two of its three largest designs, too few to choose a way by size.

- **Cost.** No LUT: only places change. In all 209 results, the cells, their parameters and their connections are those of nextpnr's first placement, compared net by net from each net's driver, and nextpnr checks that the placement is legal.
- **The solver.** With one thread, windows of 5×5 tiles and 10 s ended none that gained in a minute on the design tried; those measured are of 3×3 tiles and 2 s. OR-Tools 9.15 aborted in none of the 11 runs, so the abort of #7481 (eight threads, 5×5 tiles) was not reproduced, nor its cause found; the script now keeps the rounds solved before one. OR-Tools exists in WebAssembly under Apache-2.0 (npm's `cpsat-js`, 13 MB unpacked, and `or-tools-wasm`, 180 MB with all its variants; neither was tried), so the browser is not what rules the windows out.
- **More seeds.** Over the best of ten, on the iCE40, the ECP5 and the Gowin: 20 seeds give +0.8, +1.5 and +0.9 %; 40 give +1.8, +2.2 and +2.0 %; the whole minute (a median of 243, 107 and 74 seeds) +2.7, +3.7 and +3.1 %. The counts are read from each run's course, taking its seeds as evenly spread in time.

The product stays as it is; a slower effort level, if one is wanted (#9522), needs only more seeds.

### 4.6 Open problems justified by the table

1. **An FPGA PEKO.** Every FPGA row reports a relative gap. A generator of heterogeneous, packed-architecture instances with a provable optimum (or a tight bound) for HPWL and for routed wirelength on a real architecture graph would allow an absolute gap to be measured.
2. **Tight lower bounds for routed wirelength and delay.** The only bounds are relaxations that ignore legality; certifying a placer within 10% on a real design is impossible today.
3. **Convergence of timing-driven placement.** Conditions under which the criticality-update loop converges, and how far its fixed point is from timing-optimal, are not known.
4. **Packing's share of the gap.** Few works isolate how much QoR is lost to packing before placement; elfPlace-style direct placement suggests it is non-trivial.
5. **Statistical rigour.** Many reported 1–5% improvements are within seed variance; multi-seed reporting with confidence intervals is rare.
6. **Small devices.** Contests target UltraScale-sized designs, and small, older devices (Spartan-3E, iCE40) were not studied. On the iCE40, exact placement of whole designs is feasible up to a few tens of LCs and exact windows beyond (§4.5): nextpnr is optimal or locally optimal up to about 100 LCs and leaves 1.7–6 % of frequency on the larger designs measured. An absolute timing gap for designs of hundreds of LCs, which needs a tighter global bound than the windows give, is still open. Windows on the critical path, verified by the router, gain 2 % on average on Silinx's examples (up to 14 %), no more than extra seeds do in the same time; a delay model as faithful on designs of hundreds of LCs as on small ones, which would let the windows gain without the router's check, is open too.
7. **Learning-based placers** lack independent reproduction for FPGAs; the ASIC controversy [@cheng2023assessment] shows that evaluation against strong annealing baselines is essential.

## 5. FPGA routing: negotiated congestion, exact methods and the optimality gap

Status of evidence. Every number below was read in a fetched source (full text, abstract, or the authors' own page) on 2026-11-28; the locator is given in brackets. Statements marked **[unverified]** come from secondary snippets or from recall and must be checked before publication. Fetch logs are in Appendix A.

### 5.1 The problem and its complexity

An FPGA's interconnect is a fixed directed graph, the routing-resource graph (RRG): nodes are wires and pins, edges are programmable switches (PIPs). Routing assigns to every net a tree in the RRG from its source to all sinks such that no node is used by two nets (the *exclusivity* constraint), and, in the timing-driven variant, such that the slack of the critical paths, computed with delays that depend on the trees chosen, is maximised. Unlike ASIC routing, capacity is not soft: a solution with one overused node is not a bitstream. This makes FPGA routing a decision problem first (is this placement routable on this device, or with W tracks per channel?) and an optimisation problem second (wirelength, critical-path delay, hold slack, power).

Complexity. Even a restricted version is hard: detailed routing of two-dimensional FPGAs with switch blocks of limited flexibility was shown NP-complete by Wu and Marek-Sadowska [@wu1994computational, abstract: NP-complete "for an arbitrary fixed switch box topology" with or without doglegs, extending the Xilinx-4000-like result of @wu1993graph]; the general problem contains node-disjoint Steiner tree packing, NP-hard in general graphs. The decision version is in NP (a routing is a polynomial certificate), so SAT and ILP formulations are natural, and they are the only methods that can *prove* unroutability [@nam1999satisfiability].

What an "optimality gap" means here. Three gaps are distinct and are rarely separated in the literature:
1. the **routability gap**: the router fails although a legal routing exists (measured by minimum channel width W_min found against a proven lower bound);
2. the **wirelength/delay gap** of a legal routing against the optimum for that placement (almost never measured: no lower bound is computed at scale);
3. the **flow gap**: routing quality limited by placement, itself driven by delay and congestion estimates of a routing not yet done (the circular dependency of Section 6).

### 5.2 Taxonomy

| Family | Principle | Representatives |
|---|---|---|
| Sequential rip-up and reroute | route nets in order, rip up blockers | Nair [@nair1987simple] (ASIC precursor) |
| Negotiated congestion (PathFinder) | all nets routed every iteration; node cost = (base + history) × present-congestion; costs rise until overuse vanishes | [@mcmurchie1995pathfinder; @betz1997vpr; @swartz1998fast; @betz1999architecture] |
| Timing-driven negotiated | criticality-weighted cost mixing delay and congestion, A* with delay lookahead | VPR [@betz1999architecture], VTR 8 / AIR [@murray2020vtr; @murray2020air], Lagrangian variants [@lee2002timing], hold-aware [@fung2004simultaneous] |
| Connection-based | rip up and reroute individual source–sink connections rather than whole nets | CRoute [@vercruyce2019croute], nextpnr router2 [@yosyshq2024router2], RWRoute [@zhou2022rwroute; @zhou2020accelerating] |
| Parallel CPU | partition nets by bounding box / space; deterministic schedules or speculation | [@gort2010deterministic; @gort2012accelerating; @moctar2014parallel; @hoo2018paradro; @zhou2020accelerating; @zang2024open] |
| GPU / differentiable | massively parallel shortest paths; relaxed continuous routing optimised by gradient | Corolla [@shen2017corolla; @shen2019exploring], DiffRouter [@gao2026diffrouter] |
| Exact (BDD/SAT/ILP) | encode detailed routing as Boolean constraints; complete solver | [@wood1997fpga; @nam1999satisfiability; @nam2002new; @xu2002subsat] |
| Hybrid heuristic + exact | heuristic global/coarse routing, SAT for the remainder | [@gort2013combined; @xu2002subsat] |
| Routability prediction | estimate congestion/routability before routing (analytic or ML) | [@chan1993routability; @maarouf2018machine; @pui2017clock; @alawieh2020high] |
| Contests / benchmarks | shared designs, scoring, open baselines | ISPD 2016/2017 [@yang2016routability; @yang2017clock], FPGA'24 routing contest [@xilinx2024contest], ASIC reference ISPD 2018 [@mantik2018ispd] |

### 5.3 Negotiated congestion: what it is and what is known about its convergence

PathFinder [@mcmurchie1995pathfinder] routes every net with a shortest-path search on a cost c(n) = (b(n) + h(n)) · p(n), where p grows with present overuse and h accumulates overuse history across iterations. Nets are allowed to share resources early; the rising prices make the least-needy net move. The timing-driven form multiplies delay by criticality and congestion cost by (1 − criticality). VPR [@betz1997vpr; @betz1999architecture] made this the academic standard and added directed (A*) search [@swartz1998fast].

Convergence. There is **no general convergence proof** for PathFinder: it is a heuristic with monotone price increases, and its usual interpretation is as a Lagrangian-relaxation / subgradient method on the exclusivity constraints (Lee and Wong [@lee2002timing] relax the *timing* constraints with multipliers updated by subgradient, handle exclusivity in the net router, and note that PathFinder's congestion cost "can be interpreted as a Lagrangian multiplier" updated "in a different way from the subgradient method" (p. 179); they observe that the Lagrangian subproblem gives a lower bound (p. 178) but report none, only shorter critical paths than VPR on 13 of 17 circuits, by up to 33% (p. 180); Lagrangian relaxation is also the formulation of DiffRouter, which relaxes "connectivity and congestion constraints" into the objective [@gao2026diffrouter, abstract]). Subgradient methods give a lower bound for the *relaxed* problem only in the convex, fractional setting; the integral routing problem has a duality gap, so PathFinder's prices do not certify optimality nor unroutability. In practice routers declare failure after an iteration limit (VPR default 50 **[unverified]**), and "fails at W" is read as "unroutable at W", which conflates the heuristic's failure with the instance's infeasibility.

Quantified non-optimality and instability. Rubin and DeHon [@rubin2011timing, p. 173; Table 1 p. 176, 1000 netlist shuffles per design] show that with VPR's PathFinder "perturbations of initial conditions" make critical paths vary over 17–110%, and that VPR/PathFinder often settles on solutions that are ">33% slower than necessary". This is the strongest published evidence of the delay gap of negotiated-congestion routing: not a gap to a proven optimum, but a lower bound on the gap, given by a better solution found for the same placement. Their delay-targeted routing reduces the noise to 13% for the worst design and below 1% for most (p. 173; Table 1 p. 176).

Lower bounds on routed delay. PathFinder's own paper is, remarkably, still the clearest gap measurement in FPGA routing: its "Optimal Delay" is the critical path obtained in the first iteration, when only the delay term is in the cost, "a lower bound to the delay that can be obtained given a placement" [@mcmurchie1995pathfinder, Sec. 4.1, p. 116]. Against it, the converged routed delay is on average 2.1% and at worst 4.7% above the bound on the PREP benchmarks on Triptych (Table 1, p. 116), and on average 4.6%, at worst 12.6%, on ISCAS'93 circuits filling 25–50% of an 8×64 array (Table 2, p. 116); the only earlier figure it cites is an average 16% degradation on XC4000 (Frankle 1992) [@mcmurchie1995pathfinder, Sec. 4.1, p. 116]. On the Xilinx 3000 family the routed critical path was on average 3.5% shorter than Xilinx's own APR (Table 3, Sec. 4.2, p. 116). The abstract's claim that PathFinder "converges to a solution in which all signals are routed while achieving close to the optimal performance allowed by the placement" is thus empirical, on devices of a few hundred blocks, and with a bound that ignores congestion. Beyond this, the only bound computed routinely is the per-connection unloaded shortest-path delay (the A* lookahead / "delay without congestion"). VPR-family routers precompute it as a lookahead table, and nextpnr requires that its `estimateDelay()` "slightly overestimates" the routed delay (nextpnr FAQ, fetched) — i.e. used for search speed, not as a bound. A critical-path lower bound computed from per-connection minimum delays is valid but weak (it ignores congestion); after the 1995 PathFinder tables, no paper in our corpus reports a routed critical path against it on standard (MCNC/VTR/Titan) or commercial benchmarks. This is open problem P2.

### 5.4 Exact routing: SAT, ILP, unroutability proofs, minimum channel width

Nam, Sakallah and Rutenbar [@nam1999satisfiability] encode detailed routing (after VPR global routing, decomposed into 2-pin connections) as CNF connectivity and exclusivity constraints solved by GRASP. Their Table 1 (Sec. 6) reports, for each benchmark, the largest W proved unroutable and the smallest W routed: on MCNC circuits from 22×22 CLBs/79 nets (9symml) to 48×48 CLBs/404 nets (k2), SDR needs on average **3.6 fewer tracks per channel than SEGA** (same global routing, different detailed router), matches **VPR's W in all but two circuits** (apex7, k2), and solves satisfiable instances in **under 3 minutes**; proofs of unroutability usually take longer, and two (k2, vda) were aborted after 24 hours [@nam1999satisfiability, Sec. 6, Table 1]. The authors' key observation: "if SDR fails at T tracks/channel, VPR succeeds at T or T−1 tracks" [@nam1999satisfiability, Sec. 6] — the SAT bound is conditional on the *fixed global routing*, so it is not a proof that the placement is unroutable at W, and VPR, with its free global routing, can do better. This is the central subtlety of every "exact" FPGA routing result: exactness holds for a restricted problem (fixed global routes, fixed placement, simplified switch boxes). The journal version [@nam2002new] extends the method; BDD predecessors [@wood1997fpga] did not scale; sub-SAT [@xu2002subsat] relaxes satisfiability so that a conventional router and a SAT formulation can be coupled at larger scale.

On a commercial device, Fraisse, Joshi, Gaitonde and Kaviani applied SAT-based routing to the clock network of Xilinx UltraScale [@fraisse2016boolean] [unverified], so a SAT formulation has reached a production router for one restricted resource, the clock tree, though no gap is taken from it here.

Gort and Anderson's combined architecture/algorithm approach [@gort2013combined] routes a coarsened RRG with PathFinder and completes it with a second embedding stage **[method from search snippet of the FPL'11 version; full text not retrieved, the author host refused connections; no numbers taken]**. No published work in our corpus has produced an exact W_min with a full proof (unrestricted global routing) for a modern (≥10k LUT) benchmark, and none on a commercial device graph.

### 5.5 Production-grade routers: VTR, nextpnr, RWRoute, parallel and GPU

VTR 8 [@murray2020vtr] reports, against VTR 7 on the VTR benchmarks, reductions of 15% in minimum routable channel width, 41% in wirelength and 12% in critical-path delay, 5.3× faster run time and 3.3× lower memory [@murray2020vtr, pp. 9:1, 9:3]. The router component, AIR [@murray2020air, p. 1], is 7.1× faster than the VPR 7 router with 15% less wirelength and 18% lower critical-path delay. The fact that a mature, 20-year-old router could be improved by 15% W_min and 18% delay is itself a measure of the previous gap.

Connection-based routing. CRoute [@vercruyce2019croute] reroutes only congested connections; on Titan23 (Stratix IV model) it improves wirelength and Fmax over VPR 7.0.7 while reducing run time (abstract; numbers truncated in the fetched abstract). nextpnr's router2 states in its source header that its "core routing algorithm [is] based on CRoute", "optimised for real-world FPGA architectures in particular ECP5 and Xilinx UltraScale+" [@yosyshq2024router2]; router1 is the older net-based A* rip-up router **[router1 description from source, not a paper]**. nextpnr's routers have no published QoR study against vendor tools.

RWRoute [@zhou2022rwroute] is the first open-source timing-driven router for UltraScale+, built on RapidWright [@lavin2018rapidwright]. Reported: 4.9× faster than Vivado's router at about 10% QoR loss over 665 synthetic and 6 real designs; lumped delay model within 2% of Vivado on average; >9× for partial routing **[from search snippet of the abstract; the full abstract fetch returned only the first half]**. Zhou et al. [@zhou2020accelerating] add connection-aware parallelism; with 8 threads, 6.1× over the serial VPR 7.0.7 router **[search snippet]**.

Parallel CPU routers. Gort and Anderson [@gort2010deterministic; @gort2012accelerating] give deterministic multi-core PathFinder; Moctar and Brisk [@moctar2014parallel] speculative parallelism via the operator formulation (Galois); ParaDRo [@hoo2018paradro] spatial partitioning with scheduling and multi-sink decomposition, 5.4× mean speedup on 8 threads "with minimal impact on the quality of results" on VTR and Titan benchmarks (abstract; Table 1, Figs. 15–19). Moctar, Lemieux and Brisk [@moctar2015fast, abstract] note that routing "is similar to the NP-complete problem of computing a set of disjoint paths" and cut runtime and memory with selective RRG expansion and partial pre-routing. Zang et al. [@zang2024open, abstract] report 2× over RWRoute and a 31% better critical-path wirelength than Vivado on the FPGA'24 contest benchmarks.

GPU and differentiable. Corolla [@shen2017corolla] restricts search to dynamically expanded subgraphs to use GPU shortest paths; the journal version [@shen2019exploring] reports about 21.53× average speedup on one GPU over the serial VPR 7.0 router "with a tolerable loss in the routing quality" (abstract; Sec. 6), the subgraph restriction alone increasing routed wirelength by about 2.7% (Fig. 9). DiffRouter [@gao2026diffrouter, abstract] relaxes routing into a Lagrangian, gradient-optimised continuous problem on GPU, then legalises with detailed routing: >5× faster than RWRoute, 2× faster than Vivado, ~18% faster than the parallel router Potter, with "competitive" critical-path wirelength on FPGA'24 benchmarks.

Commercial routers. Vivado's and Quartus's routers are documented only by user guides [@amd2024ug904] (not fetched); no algorithmic description with QoR numbers exists in the open literature. Academic papers measure *against* them, never their gap to optimum.

Contests. The FPGA'24 Runtime-First Interchange Routing Contest scored each benchmark as 0.9 × wall-clock runtime + 0.1 × critical-path wirelength, ranked by mean rank [@xilinx2024contestscore]; final ranking: 1 GRoute (Guelph), 2 CUFR (CUHK), 3 AceRoute (PKU/DeePoly), 4 Team Cuckoo (PKU), 5 Hao³ (USTC) [@xilinx2024contest]. The metric is telling: runtime dominates, and wirelength — not delay, and certainly not distance to an optimum — is the quality term. The ISPD 2016/2017 contests [@yang2016routability; @yang2017clock] scored *placement* by Vivado-routed wirelength and routability, making Vivado's router the de-facto oracle. ASIC detailed-routing contests [@mantik2018ispd] likewise score DRC-clean wirelength, never against a bound.

### 5.6 Routability prediction and the timing–routing–placement circle

Placement needs routed delays and congestion to decide; routing needs a placement. Every flow cuts the circle with estimates: Chan et al. [@chan1993routability] predicted routability from placement statistics; ML congestion estimators [@maarouf2018machine; @pui2017clock; @alawieh2020high] predict Vivado's congestion maps (Alawieh et al. treat it as image translation, "high-definition" maps, and gain up to 7 % routed wirelength on the most congested ISPD 2016 design [@alawieh2020high, p. 1]; the others' numbers *[unverified]*). Pui et al. used ML routability prediction to win the ISPD 2017 clock-aware placement contest **[unverified]**. Timing-driven routers re-run static timing between iterations (criticalities lag one iteration), so the circle also exists inside routing; Rubin–DeHon's noise [@rubin2011timing] is one symptom. No work in the corpus searched (Appendix A) quantifies the optimality loss of the decomposition itself (e.g. joint place-and-route optimum versus sequential) except on toy instances.

### 5.7 Comparison table

| Work | Year | Problem | Method | Instances | Baseline | Reported gap / QoR (source locator) | Artifacts |
|---|---|---|---|---|---|---|---|
| PathFinder [@mcmurchie1995pathfinder] | 1995 | timing-driven routing | negotiated congestion | PREP on Triptych; ISCAS'93 on 8×64 array and XC3020/3090 | first-iteration delay bound; Xilinx APR | +2.1% avg/+4.7% max over bound (Tab. 1); +4.6%/+12.6% (Tab. 2); −3.5% vs APR (Tab. 3) (all p. 116) | — |
| VPR [@betz1997vpr; @swartz1998fast] | 1997–98 | routing, W_min | timing-driven PathFinder, A* | MCNC | SEGA etc. | not fetched | VPR open |
| SDR [@nam1999satisfiability] | 1999 | detailed routing | SAT (GRASP), fixed global routes | MCNC, up to 48×48 CLBs, 404 nets | SEGA, VPR | −3.6 tracks vs SEGA; = VPR on all but 2; <3 min SAT; 2 UNSAT proofs aborted at 24 h (Sec. 6, Tab. 1) | — |
| sub-SAT [@xu2002subsat] | 2002 | relaxed SAT routing | relaxed SAT + router | industrial scale (claim) | — | [unverified] | — |
| Gort–Anderson [@gort2010deterministic; @gort2013combined; @gort2012accelerating] | 2010–12 | parallel/hybrid routing | deterministic MT, PathFinder+SAT | MCNC/VTR | VPR | 2010: ~2.1× faster on 4 cores (abstract); 2012: 2.3× parallel, >7× with heuristics on 4 cores vs VPR, no significant QoR impact (abstract, p. 61) | — |
| Rubin–DeHon [@rubin2011timing] | 2011 | timing-driven PathFinder | perturbation study, delay-targeted routing | 20 MCNC, 1000 shuffles each | VPR 4.3/5.0.2 | CP varies 17–110%; often >33% slower than necessary; noise ≤13% with delay targeting (p. 173; Tab. 1 p. 176) | VPR patches, shuffler |
| Moctar–Brisk [@moctar2014parallel; @moctar2015fast] | 2014–15 | parallel / memory-efficient routing | speculative (Galois); selective RRG expansion | VPR benchmarks | VPR | faster convergence, less memory (TCAD abstract; no figure taken) | — |
| Corolla [@shen2017corolla; @shen2019exploring] | 2017–19 | GPU routing | subgraph expansion | VTR/MCNC | VPR 7.0 serial | ~21.53× avg; subgraph +2.7% WL (abstract, Fig. 9) | — |
| ParaDRo [@hoo2018paradro] | 2018 | deterministic parallel | spatial partition, scheduling | VTR, Titan (Tab. 1) | VPR | 5.4× on 8 threads, minimal QoR impact (abstract, Figs. 15–19) | — |
| CRoute [@vercruyce2019croute] | 2019 | timing-driven routing | connection-based | Titan23 | VPR 7.0.7 | better WL and Fmax, less runtime (abstract, numbers truncated) | Java, GitHub |
| VTR 8 / AIR [@murray2020vtr; @murray2020air] | 2020 | full flow / router | adaptive incremental, lookahead | VTR, Titan | VTR 7 / VPR 7 | AIR: 7.1× faster, −15% WL, −18% CPD (p. 1); VTR 8: −15% W_min, −41% WL, −12% CPD, 5.3× (p. 9:1) | open |
| Zhou et al. [@zhou2020accelerating] | 2020 | parallel connection-based | connection-aware bounding box | Titan | VPR 7.0.7 | 6.1× on 8 threads (snippet) | — |
| RWRoute [@zhou2022rwroute] | 2022 | UltraScale+ timing-driven | PathFinder, connection-based | 665 synthetic + 6 real | Vivado | 4.9× faster, ~10% QoR loss; delay model within 2% (snippet) | RapidWright, open |
| nextpnr router2 [@yosyshq2024router2] | 2020– | ECP5, iCE40, Xilinx… | CRoute-derived, threaded | — | — | no published QoR | open |
| FPGA'24 contest [@xilinx2024contest] | 2024 | runtime-first routing | various (parallel PathFinder) | contest benchmarks (UltraScale+) | RWRoute | score 0.9·runtime + 0.1·CPWL; GRoute 1st | open entries |
| Zang et al. (CUFR) [@zang2024open] | 2024 | parallel routing | partitioned parallel | FPGA'24 benchmarks | RWRoute, Vivado | 2× vs RWRoute; −31% CPWL vs Vivado (abstract) | open |
| DiffRouter [@gao2026diffrouter] | 2026 | global+detailed routing | differentiable, Lagrangian, GPU | FPGA'24 benchmarks | RWRoute, Vivado, Potter | >5× vs RWRoute, 2× vs Vivado, ~18% vs Potter, competitive CPWL (abstract) | — |
| ML congestion [@maarouf2018machine; @pui2017clock; @alawieh2020high] | 2017–20 | routability prediction | regression / CNN | ISPD'16/'17 | Vivado maps | Alawieh: up to −7 % routed WL (p. 1); Maarouf: 25 % more accurate than the prior ML model, 291× faster than a global router (p. 1); others not fetched | — |

### 5.8 What is known about optimality

1. *Proven*: FPGA detailed routing (global-to-detailed mapping) is NP-complete for any fixed switch box of the same flexibility, with or without doglegs [@wu1994computational; @wu1993graph]; SAT can prove unroutability of a fixed global routing at a given W on small MCNC instances [@nam1999satisfiability].
2. *Measured gaps*: PathFinder's 2.1–4.6% average excess over a congestion-free delay bound on 1995-size devices [@mcmurchie1995pathfinder, Tabs. 1–2, p. 116]; and lower bounds on the heuristic gap: the 17–110% delay noise and ">33% slower than necessary" of VPR's PathFinder [@rubin2011timing]; the 15% W_min / 18% delay improvements of VTR 8/AIR over VPR 7 [@murray2020vtr; @murray2020air], which show how far the previous state of the art was from its successor (and so at least as far from the optimum).
3. *Not known*: the gap of any modern router to an optimum on any realistic benchmark; PathFinder's convergence conditions; whether the runtime gains of parallel/GPU/differentiable routers trade quality in a way that a bound could expose (every such paper reports QoR *relative to* RWRoute or Vivado, both heuristics).

### 5.9 Open problems (justified by the table)

- **P1 — certified W_min at scale.** Since 1999 [@nam1999satisfiability] no row of the table reports an unroutability proof; all W_min values are heuristic. Needed: SAT/ILP with free global routing, symmetry breaking on tracks, and incremental proofs, on VTR/Titan-size designs.
- **P2 — routed-delay lower bounds.** Only the 1995 PathFinder row reports a critical path against a bound, on devices of at most 512 blocks. A Lagrangian dual (the prices PathFinder already computes) gives bounds only for relaxations; tightening them (e.g. with per-path exclusivity cuts) would turn PathFinder's history costs into a certificate.
- **P3 — convergence theory.** PathFinder and its connection-based, parallel and differentiable successors lack convergence or approximation guarantees; Rubin–DeHon's noise suggests that the fixed point is far from unique.
- **P4 — commercial-device evaluation with a common oracle.** The FPGA'24 contest measures runtime and wirelength against RWRoute; delay and hold are not scored; nextpnr's routers have no published QoR. A public benchmark with best-known solutions (as in the ISPD ASIC contests) is missing for FPGA routing.
- **P5 — the placement–routing decomposition gap.** ML predictors reproduce Vivado's congestion but no work in the corpus searched (Appendix A) measures the loss of sequential place-then-route versus a joint optimum, even on small devices where exact joint SAT is feasible.

### 5.10 Where Silinx fits

Silinx's open flow on Spartan-3E routes with nextpnr (router2, CRoute-derived) through its own chip database, with ISE as the oracle: byte-identical bitstreams and clean DRC on the examples. Small Spartan-3E designs (Basys2 / Nexys2, hundreds to a few thousand LUTs) are exactly the regime where the exact methods of Section 4 are feasible: a SAT encoding of the fixed-placement routing on the measured RRG could give certified routability and per-path delay lower bounds, measuring router2's and PAR's gap (P1, P2) on real silicon descriptions, which no published work has done for a commercial device.

## 6. Predictability and early QoR estimation


### 6.1 The problem

Every optimisation in an FPGA flow decides on a *prediction* of what a later stage will produce. HLS schedules operations against delay estimates of operators that do not yet exist as LUTs; HLS design-space exploration (DSE) ranks pragma configurations by a resource and latency report produced minutes into a flow that takes hours; a placer trades wirelength for timing before routing tells it what the delays are; a floorplanner commits to a region before knowing its congestion. The *optimality gap* of the whole flow is therefore bounded below by the *prediction gap*: a DSE that finds the true Pareto front of a wrong model returns a non-Pareto design, and a scheduler that over-estimates delay inserts registers it did not need.

Three quantities define the problem:

1. **Fidelity** — the error of an early estimate against the post-route ground truth, for each metric (LUT, FF, DSP, BRAM, achieved clock period, latency, routing congestion, power).
2. **Rank fidelity** — whether the estimate orders design alternatives correctly, which matters more for DSE than absolute error (a constant bias is harmless; a rank inversion is not).
3. **Calibration** — whether the estimator knows when it is wrong (confidence intervals, out-of-distribution detection).

The literature has concentrated almost entirely on (1), reported (2) occasionally through ADRS (average distance to reference set) in DSE papers, and barely touched (3).

### 6.2 How large the gap is: tool estimates vs post-route

The best-documented measurement is still Dai et al. [@dai2018fast]. On 1,300 samples from 65 designs (CHStone, MachSuite, S2CBench plus video kernels), each run through Vivado HLS and the full implementation flow at clock targets of 1, 2, 3, 5 and 10 ns on four 7-series devices, the HLS tool's own resource report had a *relative absolute error* (RAE, defined as |ŷ−y| / |y−ȳ|, i.e. normalised by the spread of the ground truth, not by y itself) of **141.2 % (LUT), 84.3 % (FF), 22.1 % (DSP), 14.9 % (BRAM) on the XC7Z020**, and 99.6–112.5 % (LUT) on the Artix-7, Kintex-7 and Virtex-7 parts (Table III, p. 131). The paper notes HLS-estimated LUT counts that were "on average 4.5x and up to 40x" the actual ones even for designs without BRAM, attributing the gap to the additive estimation model's blindness to logic synthesis and LUT mapping (p. 131). The introduction states the headline as 125 % (LUT) and 98 % (FF) (p. 129). Pyramid [@makrani2019pyramid] reports a comparable picture on 90 benchmarks with Vivado HLS 2017.2: average HLS estimation error (relative RMSE) of 91.7 % / 23.6 % (resource / timing) on Artix-7, 112.5 % / 28.1 % on Kintex-7 and 88.4 % / 17.2 % on Virtex-7 (arXiv:1907.12952 Table I).

Two observations follow. First, DSP and BRAM are almost "free" to predict (they are inferred from explicit operators and arrays), while LUT and FF, which carry the effect of logic optimisation and packing, are where the error is. Second, the error of the tool is not only noise: it is a systematic over-estimate, so a calibrated linear correction already recovers part of it — but Dai et al. show for LUT and FF the linear Lasso model is still at 7.9–19.6 % RAE (single- and multi-task) where the non-linear XGBoost reaches 2.5–6.2 % (Table III, p. 131).

The same gap exists for timing at the operator level: Vivado HLS's characterised operator delays ignore the mapping of operator chains onto DSP cascades and carry chains; Ustun et al. [@ustun2020delay] report a **72 % reduction in RMSE** of operation-delay prediction over Vivado HLS with a GNN (Sec. 1, p. 2) (slides: 3.97 → 1.12 RMSE **[unverified]**). LegUp [@canis2013legup] and Vitis HLS [@amd2024vitis] both document that their reported "estimated clock" is pre-synthesis and that the post-route figure must be obtained from implementation **[unverified wording]**.

### 6.3 Taxonomy

| Axis | Classes |
|---|---|
| **Stage predicted from** | source (C/C++, IR) · post-HLS report/RTL · post-synthesis netlist · post-placement · during routing |
| **Stage predicted to** | post-synthesis · post-placement · post-route (the only ground truth that matters for timing and congestion) |
| **Metric** | resource (LUT/FF/DSP/BRAM) · latency/throughput (cycles) · achieved clock period / slack · routing congestion / routability · power · wirelength |
| **Method** | analytical/model-based · classical ML on report features · GNN on CDFG/IR/netlist · image-based CNN/GAN on placement · transfer/meta learning · LLM/hybrid embeddings |
| **Use** | stand-alone estimate · surrogate inside DSE · cost term inside an optimiser (scheduler, placer) · design-closure tool-parameter tuning |
| **Uncertainty** | none (point estimate) · ensemble variance · Bayesian/GP posterior · conformal intervals |

### 6.4 Analytical estimators

Before ML, performance and resource models were built from the IR: Aladdin [@shao2014aladdin] simulates a dynamic data-dependence graph to estimate power-performance of accelerators pre-RTL; Lin-Analyzer [@zhong2016lin] estimates latency from instrumented traces; COMBA [@zhao2017comba] and FlexCL [@wang2017flexcl] give closed-form latency/resource models for pragma configurations and OpenCL kernels; HLScope+ [@choi2017hlscope] adds memory-system effects; Koeplinger et al. [@koeplinger2016automatic] combine analytical area models with small learned corrections. Prost-Boucle et al. [@prostboucle2014fast] perform DSE under resource constraints with a fast internal estimator. These models are reported at single-digit to ~20 % latency error on their chosen kernels **[unverified]**, are fast (milliseconds), and are interpretable, but they all *inherit the HLS tool's own resource model* and therefore its LUT/FF blindness. Their latency predictions are generally much better than their resource predictions because cycle counts are determined by the schedule, which the model replicates, whereas LUT counts are determined by logic synthesis, which it does not.

### 6.5 Machine-learned HLS QoR estimators

**Report-feature models.** Dai et al. [@dai2018fast] extract 87 features from the HLS report (target and achieved clock, operator bit-width statistics, resource estimates, etc.) and train Lasso, ANN and XGBoost, single- and multi-task; XGBoost is best (RAE 0.1–10.0 % across resources and devices) (Table III). Pyramid [@makrani2019pyramid] stacks LR, ANN, SVM and RF models (individually 14–23 % average error: LR 23 %, ANN 14 %, SVM 19 %, RF 15 % (arXiv:1907.12952, p. 5, Table III)) into an ensemble trained on Minerva-optimised targets, reporting 3.5–6.3 % average error across the three families for resource and timing (Pyramid-TP 6.3 %/3.8 % on Artix-7; Pyramid-TPA 4.7–4.9 %) (arXiv:1907.12952, table "Average error of Pyramid estimations"). Both need the HLS step to run first; they remove only the logic-synthesis-to-route part of the flow.

**Graph models on the CDFG/IR.** Wu et al. [@wu2022gnnhls] benchmark GNN architectures for post-implementation prediction directly from the program graph, without running HLS; their best knowledge-rich PNA-R reaches MAPE 7.06 % DSP, 4.02 % LUT, 5.78 % FF, 5.39 % CP on DFGs and 8.95 / 10.27 / 11.22 / 5.81 % on CDFGs (arXiv:2201.06848, main results table) — the CDFG (control-flow) case is clearly harder. IronMan [@wu2021ironman] embeds a GNN predictor (GPP) in an RL-driven DSE and reports LUT MAPE of 7.4 % (synthetic DFGs) and 9.2 % (real-case DFGs) against Vivado HLS's 122.4 % and 92.2 %, and an average reduction of the HLS error by **10.9× (resources) and 5.7× (timing)** (arXiv:2102.08138 §6.5, Fig. 5 text); IronMan-Pro [@wu2023ironmanpro] extends it to multi-objective DSE. Gao et al. [@gao2024hierarchical] build a hierarchical source-to-post-route GNN (loop-level then function-level) and report post-route errors below 10 %: lowest 8.54 % latency, 6.94 % DSP, 9.99 % FF, 9.65 % LUT, on applications from CHStone/PolyBench, and a DSE ADRS of 6.91 % (arXiv:2401.08696 Table III and §V). Ustun et al. [@ustun2020delay] apply a GNN at the operator level to correct delay estimates fed back into scheduling — one of the few works where the prediction is *used inside* the optimiser and measured by its downstream effect.

**DSE surrogates.** GNN-DSE [@sohrabizadeh2022gnndse] trains a GNN surrogate on Merlin-compiler designs to replace HLS runs in AutoDSE [@sohrabizadeh2021autodse]; HARP [@sohrabizadeh2023harp] adds hierarchical augmentation for robustness. Earlier, Liu and Carloni [@liu2013learning] used random-forest surrogates with transductive sampling for DSE; Mahapatra and Schafer [@mahapatra2014mlcad] used ML inside simulated annealing; Kuang et al. [@kuang2023hgbo] combine hierarchical GNN and Bayesian optimisation. Schafer and Wang's survey [@schafer2020survey] classifies the DSE surrogates and notes that most are evaluated against HLS *reports*, not post-route results — the very quantity Dai et al. show to be wrong by ~100 % for LUTs. This is the central methodological weakness of the DSE literature: an ADRS measured against HLS-report Pareto fronts measures agreement with a biased oracle.

**Transfer and meta-learning.** Kwon and Carloni [@kwon2020transfer] transfer DSE models across applications with a shared feature space; Bai et al. [@bai2022crossplatform] use meta-learning to adapt GNN predictors to new kernels with few samples. A later work reports, on HLSyn when moving to a new toolchain version, a 2.38× performance improvement over AutoDSE and 5.75× sample efficiency *[unverified]* (second-hand, via a search summary). Transfer across *tool versions* and *devices* — not only across kernels — is the practical requirement and is rarely evaluated.

### 6.6 Power estimation

HL-Pow [@lin2020hlpow] learns power from HLS-level features with activity from simulation; its best model (a CNN) reaches 4.67 % (24.03 mW) mean absolute error, measured against on-board power (arXiv:2009.00871 §V). PowerGear [@lin2022powergear] uses a heterogeneous edge-centric GNN on the HLS graph and estimates total and dynamic power of unseen designs with 3.60 % and 8.81 % error against on-board measurement, where Vivado's own estimate averages 21.82 % (arXiv:2201.10114 abstract and §V). PRIMAL [@zhou2019primal] (ASIC reference) learns cycle-level power from RTL register traces. These two works are the exception in this section: their ground truth is board measurement, and they show the vendor estimator itself is ~20 % off. Their scale is small (tens of PolyBench-type kernels on one board (same sources)), so whether the error holds across devices is open.

### 6.7 Timing prediction after synthesis and placement

At the RTL/netlist level, the ASIC literature leads: Barboza et al. [@barboza2019timing] predict post-route slack before routing with reduced pessimism; Guo et al. [@guo2022timing] use a timing-engine-shaped GNN for pre-routing slack. On FPGAs, the pre-route delay model inside VPR/Tatum [@murray2018tatum; @murray2020vtr] uses a lookahead delay map rather than learning. LAMDA [@ustun2019lamda] and InTime [@kapre2015intime] predict final timing from early stages in order to tune tool parameters for closure; LAMDA notes that the earlier the stage, the weaker its features' correlation with post-place-and-route results: estimating from pre-routing features would speed tuning 5×, from pre-placement 10×, from pre-packing 175×, at a growing risk to closure [@ustun2019lamda, p. 2]. Zheng et al. [@zheng2014highlevel] show that HLS can recover period by recognising multicycle paths at behavioural level — the inverse problem: making the timing model *coarser and correct* rather than finer.

### 6.8 Congestion and routability prediction

From HLS: Zhao et al. [@zhao2019congestion] trace post-route congestion back to IR operations and predict vertical and horizontal congestion with **6.71 % and 10.05 % error** using GBRT — the abstract's figures are the *median* absolute errors of the filtered GBRT model; its mean absolute errors are 9.59 % / 14.54 % / 9.70 % (vertical / horizontal / average) [@zhao2019congestion, p. 4, Table IV] — enabling source-level hotspot feedback. From placement: Maarouf et al. [@maarouf2018machine] and Martin et al. [@martin2021effective] predict FPGA routing utilisation during placement with classical ML; Yu and Zhang [@yu2019painting] and Alawieh et al. [@alawieh2020high] treat placement as an image and forecast congestion maps with conditional GANs; Yu and Zhang report per-pixel accuracy of 43.3–74.9 % on unseen designs (VTR-type designs of 419–9,503 LUTs, Vivado) [@yu2019painting, p. 4, Table 2] — far from the ~10 % errors of scalar predictors, because a map is a much harder target; Alawieh et al. report up to 7 % less routed wirelength on the most congested ISPD 2016 design when their prediction drives the placer [@alawieh2020high, p. 1], their map-accuracy figures not transcribed **[not transcribed]**; Goswami and Bhatia [@goswami2021congestion] use regression. Pistorius and Hutton [@pistorius2003placement] measure Rent exponents of placed FPGA designs to evaluate architectures. The MLCAD 2023 FPGA macro-placement contest made routability prediction the scoring loop of a placer **[unverified]**.

### 6.9 A-priori wirelength: Rent's rule

The theory predates ML by decades. Rent's rule (T = t·g^p) [@landman1971rent] relates terminal count to gate count of partitions; Donath [@donath1979wire] derived the average interconnect length of a hierarchical placement from it; Davis, De and Meindl [@davis1998stochastic] gave a complete stochastic wire-length distribution; Stroobandt [@stroobandt2001apriori] surveys the a-priori estimates. For FPGAs, Fang (a Master's thesis supervised by Rose) [@fang2008rent] models routing demand early from logic-block and routing-architecture parameters, Lam et al. [@lam2008analytical] relate logic architecture to density analytically, and Kannan et al. [@kannan2004metrics] propose metrics for comparing interconnect estimators. These models give *distributions*, not per-net values, and their parameter p must itself be measured from a partitioned netlist; they remain the only estimators with a principled lower-bound flavour (a design with Rent exponent p needs routing capacity that grows as a function of p), which ML models lack.

### 6.10 Comparison table

| Work | Year | Target metric | From → to | Method | Dataset / devices | Error reported | Artifacts |
|---|---|---|---|---|---|---|---|
| Dai et al. [@dai2018fast] | 2018 | LUT, FF, DSP, BRAM, clock | HLS report → post-impl. | Lasso/ANN/XGBoost, 87 features | 1,300 samples, 65 designs; Z-7020, A7-100T, K7-160T, V7-585T | HLS: 141.2 % LUT RAE (Z-7020); XGB: 3.7 % (Tab. III) | dataset released (abstract) |
| Pyramid [@makrani2019pyramid] | 2019 | throughput, area, Fmax | HLS report → post-impl. | stacked ensemble | 90 benchmarks; A7/K7/V7, Vivado 2017.2 | 3.5–6.3 %; HLS 88.4–112.5 % res., 17.2–28.1 % timing (Tab. I) | none found |
| Zhao et al. [@zhao2019congestion] | 2019 | routing congestion | HLS IR → post-route | GBRT, LR, ANN | Vivado HLS kernels | MedAE 6.71 % V / 10.05 % H; MAE 9.59/14.54 % [@zhao2019congestion, p. 4, Table IV] | none found |
| Ustun et al. [@ustun2020delay] | 2020 | operator delay | HLS IR → post-route | GNN (D-SAGE) | DSP-heavy datapaths | −72 % RMSE vs Vivado HLS (Sec. 1) | code [unverified] |
| IronMan [@wu2021ironman] | 2021 | resources, timing | IR → post-impl. | GNN + RL DSE | synthetic DFGs [unverified] | LUT MAPE 7.4–9.2 % vs HLS 92.2–122.4 % | code |
| Wu et al. [@wu2022gnnhls] | 2022 | resources, timing | IR → post-impl. | GNN benchmarking | synthetic + real DFG/CDFG | PNA-R LUT 4.02 % (DFG), 10.27 % (CDFG) | dataset + code |
| GNN-DSE [@sohrabizadeh2022gnndse] | 2022 | latency, util. | pragma'd C → post-HLS | GNN surrogate | Merlin, MachSuite/PolyBench | [unverified] | code |
| HARP [@sohrabizadeh2023harp] | 2023 | latency, util. | pragma'd C → post-HLS | hierarchical GNN | HLSyn | prediction loss −12–34 % vs GNN-DSE (p. 2) | code |
| Gao et al. [@gao2024hierarchical] | 2024 | post-route QoR | source → post-route | hierarchical GNN | [unverified] | 6.9–10 % per metric; ADRS 6.91 % (Tab. III) | [unverified] |
| HL-Pow [@lin2020hlpow] | 2020 | power | HLS → on-board power | CNN, GBDT… | PolyBench kernels | 4.67 % MAE (24.03 mW) | none found |
| PowerGear [@lin2022powergear] | 2022 | power | HLS graph + activity → on-board power | edge-centric GNN | PolyBench kernels | 3.60 % total, 8.81 % dynamic; Vivado 21.82 % | code (p. 1) |
| Maarouf et al. [@maarouf2018machine] | 2018 | routing util. | placement → route | ML regression | UltraScale, 12 ISPD 2016 designs (p. 1) | 25 % more accurate than the previous ML model, competitive with a global router, 291× faster (abstract, p. 1) | none found |
| Alawieh et al. [@alawieh2020high] | 2020 | congestion map | placement → route | cGAN | ISPD 2016 (up to 1.1M cells, p. 4) | NRMS, pixel accuracy, SSIM (Tables 5–7) [not transcribed]; up to −7 % routed WL when used in placement (p. 1) | none found |
| Yu & Zhang [@yu2019painting] | 2019 | congestion map | placement → route | cGAN | 8 designs, 200 placements each, Vivado | per-pixel acc. 43.3–74.9 % (unseen design) [@yu2019painting, p. 4, Table 2] | none found |
| Fang [@fang2008rent] | 2008 | routing demand | architecture parameters → channel width | empirical analytic model | VPR/MCNC benchmarks | MAPE 6.2 % training, 5.8 % validation (fully flexible routing) (p. 50, Tables 4.2–4.3) | — |
| LAMDA [@ustun2019lamda] | 2019 | timing | early stages → post-route | ML | Intel Quartus Pro (p. 1) | classifier accuracy 0.73–0.88 vs InTime's 0.56–0.82 on InTime's designs (p. 3, Table IV); closure 5.43× faster than DATuner (p. 1) | — |
| DB4HLS [@ferretti2021db4hls] | 2021 | dataset | — | exhaustive DSE | >100,000 points, 39 MachSuite functions (p. 1); Vivado HLS 2018.2, xczu9eg @10 ns *[abstract]* | — | MySQL DB |
| HLSyn [@bai2023hlsyn] | 2023 | dataset | — | pragma DSE | 42 kernels, >42,000 designs *[abstract]* | — | GitHub |
| ForgeHLS [@peng2025forgehls] | 2025 | dataset | — | BO-driven pragma insertion | >400k designs, 846 kernels, >200k CPU-h *[abstract]* | — | GitHub |

### 6.11 Benchmarks and datasets

Kernel suites — CHStone [@hara2008chstone], MachSuite [@reagen2014machsuite], PolyBench, S2CBench — are the raw material. Datasets with labels: Dai et al.'s release (post-implementation, four devices) is small but has the right ground truth. DB4HLS [@ferretti2021db4hls] is large (>100,000 points from exhaustive explorations of 39 MachSuite designs) but its labels are Vivado HLS 2018.2 synthesis outcomes at a single device and clock *[abstract]*. HLSyn [@bai2023hlsyn] (42 kernels, >42,000 designs) labels Merlin-compiler designs generated with AutoDSE's heuristics, run through the SDx (v1) and Vitis (v2) HLS flows, i.e. post-HLS reports (NeurIPS paper §6.3). ForgeHLS [@peng2025forgehls] scales to >400k designs over 846 kernels *[abstract]* and extracts latency and resources from Vitis HLS's `csynth.xml` (arXiv:2507.03255 App. H). For RTL-level and placement-level work, CircuitNet [@chai2023circuitnet] (ASIC), Koios [@arora2021koios] and the VTR benchmarks [@murray2020vtr] provide designs but few labelled post-route timing/congestion datasets for FPGAs. **The largest datasets carry the least trustworthy labels**: none of DB4HLS, HLSyn or ForgeHLS (confirmed in the full texts of HLSyn and ForgeHLS) labels every point with post-route timing and utilisation, so models trained on them learn to reproduce the HLS tool's estimate, including the 100 % LUT error.

### 6.12 Uncertainty and confidence

Almost every work reports a point estimate and a mean error. Ensembles (Pyramid) give variance implicitly but do not report it. Bayesian-optimisation DSE uses a Gaussian-process posterior for acquisition: Prospector [@mehrabi2020prospector] does so for HLS accelerators, HGBO-DSE [@kuang2023hgbo] with a GNN front end, ForgeHLS's data generator with scikit-optimize (arXiv:2507.03255 App. H) — but none reports the calibration of that posterior (coverage of its intervals) against post-route results. Conformal prediction [@angelopoulos2023conformal] offers distribution-free intervals with guaranteed coverage under exchangeability and would be directly applicable; a dedicated search (method file, queries U1–U4) found no FPGA/HLS QoR paper using it, nor one reporting interval coverage. Out-of-distribution behaviour — a kernel unlike the training set, a new device, a new tool version — is where the models fail, and the transfer-learning works [@kwon2020transfer; @bai2022crossplatform] are the only ones that measure it.

### 6.13 What is known

1. HLS tools' resource reports are wrong by ~100 % RAE (Dai et al.'s metric, normalised by the spread of the ground truth; in plain terms, LUT estimates on average 4.5× and up to 40× the actual count, p. 131) for LUT and FF and ~10–20 % for DSP and BRAM on 7-series parts [@dai2018fast]; their timing estimates are wrong by 17–28 % relative RMSE [@makrani2019pyramid].
2. Non-linear learned corrections from report features cut LUT/FF RAE to a few percent in-distribution [@dai2018fast].
3. GNNs on the program graph can predict without running HLS, at 4–11 % MAPE in-distribution [@wu2022gnnhls; @gao2024hierarchical].
4. Congestion is predictable from IR with ~7–15 % error [@zhao2019congestion, p. 4, Table IV] and from placement images with GANs.
5. Rent's-rule models give principled a-priori wirelength distributions but not per-design accurate values.
6. Errors are self-reported on the authors' own splits; we found no independent reproduction of any headline number above.

### 6.14 Open problems (justified)

1. **Post-route labels at scale.** The big datasets label with HLS output; the post-route datasets are ~10³ samples. Justification: §6.2 shows the label itself is off by ~100 % for LUTs, so a surrogate's ADRS on HLS labels says nothing about post-route optimality.
2. **Rank fidelity and decision-quality metrics.** MAPE/RAE are reported; Kendall τ or the regret of the DSE decision against post-route Pareto fronts are rarely. Justification: DSE needs order, not values. (Phase 8, §6.15, reports Kendall τ: 0.68 for LUTs and flip-flops, 0.51 for Fmax.)
3. **Calibrated uncertainty.** No conformal or calibrated intervals in FPGA QoR prediction were found in the corpus searched (Appendix A) (§6.12). Justification: an optimiser that knows its predictor is unsure can spend a real flow run there (active learning), which is the obvious way to close the gap cheaply. (Phase 8, §6.15, gives split-conformal intervals and measures their coverage: 90–91 % at a nominal 90 %, with wide intervals.)
4. **Transfer across tool versions and devices.** Models are trained on one Vivado version and one part; vendor releases change the mapping. Justification: [@dai2018fast] needed per-device models; [@bai2022crossplatform] addresses kernels, not devices.
5. **Prediction as a cost term, measured end-to-end.** Only [@ustun2020delay] measures what a better predictor buys after scheduling; the right figure of merit is the QoR of the final design, not the prediction error.
6. **Open ground truth.** Nearly all labels come from closed vendor tools whose estimators are themselves undocumented, so results cannot be re-derived. An open flow with a bit-exact path from source to routed design (Yosys + nextpnr/VPR) allows labels to be regenerated, audited and versioned — none of the datasets above uses one. (Phase 8, §6.15, labels the HLS's designs with Yosys and nextpnr-ecp5, regenerable by one script.)
7. **Lower bounds.** No predictor gives a bound (e.g. "this kernel cannot fit below N LUTs on this fabric"). Rent-type theory is the only route to one; combining it with learned models is unexplored.
8. **Power ground truth.** Predictors are validated against vendor power models, not board measurements (§6.6).

### 6.15 Where an open educational toolchain fits

A flow such as Silinx's (Yosys synthesis, its own pack/place/route and bitgen checked byte-identical against ISE on Spartan-3E) can label every point with real post-route utilisation and timing, deterministically and without licences, which is exactly what problems 1, 4 and 6 lack. Its scale (small devices, teaching designs) limits it to methodology rather than to state-of-the-art accelerator benchmarks, but it can measure the *estimate-vs-post-route gap of its own early reports* — the quantity [@dai2018fast] measured for Vivado HLS — and publish it with the dataset.

**Measured: the HLS's size and speed predicted with calibrated intervals (2026, this study, #8027).** Phase 8 of the
research line labels the HLS's designs (its kernels, its test designs and the corpus, `scripts/qor-predict.mjs`) at
20, 10 and 5 ns with an open flow — Yosys `synth_ecp5` and nextpnr-ecp5 on an ECP5-85F, each design behind a serial
shift-register wrapper so that it needs three pins, the wrapper's kept flip-flops left out — and predicts each label
from what the HLS knows before synthesis: its operations by kind weighted by width, its registers' bits, its states, its
latency and its blocks. A ridge regression on logarithms is checked leaving each design (all its clocks) out, with
split-conformal (CV+) intervals of nominal coverage 90 %. On 228 labelled points (76 designs; 18 runs where nextpnr
failed and 15 stopped after 10 minutes are left out):

| Label | Median APE | Median baseline | MAPE | Kendall τ | 90 % interval coverage | Median width |
|---|---|---|---|---|---|---|
| LUTs | 47 % | 91 % | 85 % | 0.68 | 90.2 % | ×22.9 |
| Flip-flops | 48 % | 89 % | 73 % | 0.68 | 91.2 % | ×12.9 |
| Fmax | 32 % | 45 % | 37 % | 0.51 | 90.2 % | ×4.1 |

The intervals are calibrated (coverage at the nominal 90 %) and the order of the designs is mostly right, but the
points are far less precise than the published learned estimators' (§6.5), whose labels come from many variants of few
kernels; here every design is new to its model, the honest setting, and the intervals say how little a handful of
counts can know. The labels are deterministic and regenerated by the script, which is what problem 6 asks for.

## 7. Machine learning applied to EDA optimisation: claims, baselines and optimality gaps

### 7.1 Problem framing

The other sections of this review measure optimality gaps of classic algorithms: the distance between what a synthesis, placement or routing tool returns and a lower bound or the best known solution. Machine learning (ML) enters this picture in three roles, each with its own notion of a gap:

1. **ML as the optimiser**: reinforcement learning (RL) placing macros, an agent choosing a logic-synthesis recipe, a surrogate model steering an HLS design-space exploration (DSE). The question is whether the learned method gets closer to the best known solution, or gets there faster, than a well-tuned classic search (simulated annealing (SA), analytical placement, Bayesian optimisation (BO), a commercial tool) **at equal compute**.
2. **ML as the generator**: large language models (LLMs) writing RTL or HLS C. The first gap is functional (does the code pass a test bench, or an equivalence check?); only then comes a quality-of-results (QoR) gap against a reference design.
3. **ML as the flow operator**: LLM agents that call EDA tools, read reports and edit scripts. The gap is end-to-end QoR and the reliability of the loop.

QoR *prediction* (surrogates of timing, congestion, area) is the subject of another section and appears here only inside an optimiser.

Three questions organise the section: **generalisation** (does a model trained on some designs help on unseen ones?), **honest baselines** (tuned annealer, modern analytical placer, current commercial tool, equal runtime), and **reproducibility and verification** (code, data and weights released; independent reproduction; generated output formally checked).

### 7.2 Taxonomy

| Axis | Classes |
|---|---|
| Task | macro placement / floorplanning; FPGA placement; logic-synthesis recipe search; HLS pragma DSE; RTL/HLS code generation; RTL optimisation; assertion generation; agentic flow control |
| Paradigm | on-policy RL (policy gradient, PPO, A2C); offline RL / decision transformers; MCTS + learned prior; supervised surrogate + search (GNN + heuristic/BO); LLM prompting, fine-tuning, RL from execution feedback |
| What generalises | nothing (per-design online learning: a learned heuristic search); pre-trained encoder + fine-tuning; zero-shot policy |
| Baseline class | random / greedy; default script (`resyn2`); untuned SA; tuned SA / GA / BO at equal evaluations; analytical (RePlAce, DREAMPlace); commercial tool; human expert |
| Evaluation | proxy (HPWL, density, congestion); post-route PPA; AIG node count / mapped area-delay; HLS-report latency and resources; functional pass@k; formal equivalence |

### 7.3 RL for macro placement: the AlphaChip case

#### 7.3.1 The claim

Mirhoseini, Goldie et al. posted the method in 2020 [@mirhoseini2020chip] and published it in *Nature* in 2021 [@mirhoseini2021graph]. An agent places macros one by one on a gridded canvas; standard cells are placed by a force-directed method; the reward is a weighted proxy of wirelength, density and congestion; a graph-neural-network encoder pre-trained on many blocks is reused, which the authors present as the source of transfer. The preprint claims placements "in under 6 hours" that are superhuman or comparable to human experts on accelerator netlists (arXiv:2004.10746, abstract l. 38 and Sec. 1 l. 93, fetched). The *Nature* version states that "in under six hours" the method generates floorplans "superior or comparable to those produced by humans in all key metrics" (p. 207) [@mirhoseini2021graph]. The 2024 addendum names the method AlphaChip and answers the reproduction debate: pre-training "significantly improves its speed, reliability, and placement quality", and a checkpoint pre-trained on 20 TPU blocks is released; training to convergence with the paper's resources (16 workers, each with 1 GPU and 32 RL environments on 10 CPUs) is presented as required; and clustering without the initial placement from physical synthesis does not degrade a TPU-v6 block (Table 1) (p. E10) [@goldie2024addendum]. In their 2024 reply, Goldie, Mirhoseini and Dean state that AlphaChip was used for "three additional generations of TPU" (arXiv:2411.10053, Fig. 1 caption, l. 58, fetched) [@goldie2024thatchip]. The code was released as *Circuit Training* [@circuittraining2021].

#### 7.3.2 The independent assessment

Cheng, Kahng, Kundu, Wang and Wang (ISPD 2023, DOI 10.1145/3569052.3578926; updated version in *IEEE TCAD*, arXiv:2302.11014 v3) [@cheng2023assessment; @cheng2023updated] re-implemented the missing pieces openly [@macroplacement2023], built a stronger SA baseline using go-with-the-winners and multithreading, released sub-10 nm testcases (TSMC 7 nm Ariane, ASAP7), and used a commercial place-and-route tool's post-route PPA as the "true reward" (abstract, fetched). They compared CT-Scratch (Circuit Training from scratch), CT-AC (fine-tuning the released AlphaChip checkpoint), CT-Ours (fine-tuning their own pre-trained checkpoint), SA, RePlAce and a commercial macro placer (Sec. IV, fetched). Findings in the fetched text:

- "SA outperforms CT-Scratch" (Sec. V, l. 677);
- the proxy cost optimised in Circuit Training "correlates weakly with final post-route PPA metrics" (Kendall rank correlations, Table IX; conclusion);
- scalability of Circuit Training and the benefit of its pre-training "remain unconfirmed" (abstract);
- it "remains an open research question whether classical meta-heuristic methods will continue to stay ahead of data-hungry AI/ML methods" (conclusion).

The ISPD 2023 version reports per-testcase numbers: on the 17 ICCAD04 testcases RePlAce beats SA and SA beats Circuit Training in proxy cost on all 17, and SA beats it in HPWL on 16 (Table 6, p. 164); its conclusion adds that SA gives a better proxy cost on 4 of 6 modern testcases, that human experts outperform Circuit Training on the large macro-heavy BlackParrot and MemPool, and that a poor initial placement degrades routed wirelength by up to 10% (p. 165) [@cheng2023assessment]. The per-testcase tables of arXiv:2302.11014 v3 are not transcribed here. The comparison of Sec. 5.1 is more mixed than the proxy cost alone: Circuit Training gives a better TNS than SA in 4 of 6 cases (SA a better routed wirelength in 5 of 6 and a better proxy cost in 4 of 6), Circuit Training has the best proxy cost of all macro placers in 2 of 6 cases, and in routed wirelength the commercial macro placer and AutoDMP [@agnesina2023autodmp] "consistently dominate the other macro placers" (p. 162) [@cheng2023assessment]. AutoDMP couples the GPU placer DREAMPlace with multi-objective hyperparameter tuning and places macros and standard cells together *[abstract]* [@agnesina2023autodmp].

#### 7.3.3 The "False Dawn" critique and the reply

Markov's "The False Dawn" (arXiv:2306.09633 v10; a shorter version in *Communications of the ACM*, DOI 10.1145/3676845) [@markov2023falsedawn; @markov2024cacm] argues that the Nature paper "withheld critical methodology steps along with most inputs" (abstract, l. 17), that two separate evaluations found the RL method behind human designers, SA and commercial software and slower, and that in a 2023 open research contest "RL methods weren't in top 5" (abstract, l. 24). Goldie, Mirhoseini and Dean reply (arXiv:2411.10053, Sec. 1, l. 26-34) that the ISPD 2023 study "did not pre-train the RL method", used "20x fewer RL experience collectors and half as many GPUs", "did not train to convergence" and "evaluated on test cases that are not representative of modern chips". The TCAD update of Cheng et al. responds by evaluating fine-tuning from the released AlphaChip checkpoint and from their own pre-trained one (Sec. IV of v3, fetched), and still finds the benefit of pre-training unconfirmed (abstract).

Stated neutrally: (a) the original claims rest on proprietary TPU blocks and an unreleased pre-training corpus; (b) open replications on public designs with post-route PPA have not shown the RL method beating strong SA, analytical or commercial baselines; (c) the original authors dispute that those replications ran the method as intended; (d) no third party has evaluated it on the original TPU blocks. The gap this method closes relative to strong classic baselines is therefore **not established on public evidence**.

#### 7.3.4 Later learning-based macro placers

- **MaskPlace** (NeurIPS 2022) [@lai2022maskplace]: on its illustrative example it reports HPWL 0.83 × 10^7 with 0% overlap, against 3.45 × 10^7 for the Nature method's "Graph Placement" and 1.04 × 10^7 (8.06% overlap) for DREAMPlace (arXiv:2211.13382, Fig. 1 caption, l. 65-67, fetched).
- **ChiPFormer** (ICML 2023, offline decision transformer) [@lai2023chipformer]: "significantly better placement quality while reducing the runtime by 10×" on 32 circuits, quality normalised HPWL on ISPD05 (arXiv:2306.14744, abstract and Fig. 1, l. 40-48, fetched).
- **WireMask-BBO** (NeurIPS 2023) [@shi2023wiremask]: three "simple" black-box optimisers (random search, BO, a (1+1)-EA) over a wire-mask-guided greedy decoder were "sufficient for the superior performance over previous methods" (arXiv:2306.16844 v3, Sec. 4, l. 402-409, fetched). The decoder, not the learning, carries much of the gain.
- **EfficientPlace** (ICML 2024, MCTS + local policy) [@geng2024efficientplace, p. 1].
- **ChiPBench** [@wang2024chipbench]: 20 circuits (CPU, GPU, microcontrollers), six AI-based placers run through the full physical flow; intermediate surrogate metrics "frequently reveal a substantial misalignment" with final PPA (arXiv:2407.15026 v2, abstract, p. 1, fetched).

Most of these works report HPWL proxies on ISPD 2005-style benchmarks rather than post-route PPA against a tuned commercial flow; ChiPBench and Cheng et al. are the exceptions, and both find that proxy wins do not carry over.

### 7.4 ML in FPGA placement

FPGA placement uses a discrete, heterogeneous grid, and its classic baselines are strong and open: VPR's annealer, and analytical placers.

- **RLPlace** (Elgammal, Murray, Betz, *IEEE TCAD* 2022, DOI 10.1109/TCAD.2021.3109863) [@elgammal2022rlplace] learns, inside VPR's annealer, which perturbation (move type) to propose. Its baseline is the tuned annealer itself, which makes it one of the few honest comparisons in this area: on Titan23 it cuts CPU time 2.5× at quality comparable to VTR 8, or improves wirelength by 8 % (high CPU budget) to 26 % (low budget) at equal CPU time [@elgammal2022rlplace, p. 2532].
- **DREAMPlaceFPGA** (ASP-DAC 2022, DOI 10.1109/ASP-DAC52403.2022.9712562) [@rajarathnam2022dreamplacefpga] uses a deep-learning *toolkit* (GPU autodiff) for analytical placement, not learning. It is listed because it is often mistaken for ML placement.
- The **MLCAD 2023 FPGA macro-placement contest** [@bustany2023mlcad] and Vivado's ML-based implementation strategies [@amd2024ug904] *[unverified]*.

There is no FPGA counterpart to the AlphaChip claim, and no fetched evidence of learning closing an optimality gap in FPGA placement.

### 7.5 ML for logic-synthesis recipes

ABC optimises an And-Inverter Graph (AIG) through a sequence of transformations (balance, rewrite, refactor, resub…), which makes recipe search a black-box sequencing problem.

| Work | Venue | Method | Benchmark | Baseline | Reported result (fetched location) | Artifacts |
|---|---|---|---|---|---|---|
| Yu et al. [@yu2018developing] | DAC 2018 | CNN classifier over random flows | — | random flows | *[unverified]* | — |
| LSOracle [@neto2019lsoracle] | ICCAD 2019 | classifier chooses AIG/MIG per partition | EPFL | ABC | ASIC (ASAP 7 nm) area-delay product −6.87 % on average (up to −10.26 %) vs AIG and −2.70 % (up to −6.27 %) vs MIG [@neto2019lsoracle, p. 1] | code |
| DRiLLS [@hosny2020drills] | ASP-DAC 2020 | A2C agent over ABC transforms; area under a delay constraint | EPFL | exploration methods incl. expert scripts | QoR improved "by an average of 13%" (arXiv:1911.04021, abstract, l. 25-29) | code |
| OpenABC-D [@chowdhury2021openabcd] | dataset 2021 | 870,000 AIGs from 1500 synthesis runs of 29 open designs | — | — | arXiv:2110.11292, abstract l. 29-30, Sec. 1 l. 72 | data, code |
| BOiLS [@grosnit2022boils] | DATE 2022 | Bayesian optimisation over sequences | EPFL | RL (DRiLLS), GA | **[numbers not transcribed; arXiv:2111.06178 fetched]** | code |
| FlowTune [@neto2023flowtune] | TCAD 2022 | multi-armed bandit over flows | EPFL | `resyn2` and others | outperforms hand-crafted and ML-explored flows in QoR, orders of magnitude faster than ML approaches (arXiv:2202.07721 v2, abstract; no headline figure) | code |
| Bulls-Eye [@chowdhury2023bullseye] | TCAD 2023 | few-shot predictor + active search | OpenABC-D | SA, DRiLLS | 2x–10x run-time improvement and better QoR than state-of-the-art ML (arXiv:2204.02368 v1, abstract) | code |
| ABC-RL [@chowdhury2024abcrl] | ICLR 2024 | MCTS + pre-trained policy, weighted by the netlist's novelty | MCNC, EPFL, ISCAS | MCTS, MCTS + learning, Mirhoseini-style agent | up to 24.8% geometric-mean ADP improvement over SOTA and up to 9× less runtime at iso-QoR (arXiv:2401.12205, Sec. 1, l. 196-199) | code |

Two lessons recur. First, the honest baseline for recipe search is not `resyn2` but a tuned black-box search (SA, GA, BO) with the same number of ABC calls. Second, ABC-RL states that "for netlists that differ significantly from those in the training dataset, pre-trained agents hurt by diverting search towards suboptimal recipes", and down-weights the learned policy on novel designs (arXiv:2401.12205, Sec. 3, l. 177-186). This is the field's own evidence of weak out-of-distribution generalisation. All gains are measured on AIG nodes or ABC-mapped area-delay, not on post-implementation FPGA QoR.

### 7.6 ML for HLS pragma DSE

| Work | Venue | Method | Benchmark | Baseline | Result (fetched location) | Artifacts |
|---|---|---|---|---|---|---|
| AutoDSE [@sohrabizadeh2021autodse] | FPGA 2021 (DOI 10.1145/3431920.3439464) | bottleneck-guided coordinate search, no ML | MachSuite, Rodinia (Merlin) | manual Merlin pragmas; S2FA, lattice-traversing DSE, GP-based BO | 19.9× over one CPU core and 0.93× the manual designs (geomean, 1.1 h) [@sohrabizadeh2021autodse, p. 18]; 3.6× / 4.3× / 17.9× over S2FA / lattice / BO [@sohrabizadeh2021autodse, p. 19, Table 5] | code |
| GNN-DSE [@sohrabizadeh2022gnndse] | DAC 2022 (DOI 10.1145/3489517.3530409) | GNN + MLP surrogate on a program graph, then search; database seeded by AutoDSE | MachSuite / Polybench | AutoDSE | DSE speedups of 18×/26×/350× on gesummv/bicg/2mm, kernels not in the training set (arXiv:2111.08848, Sec. 5, l. 663 and Fig. 11) | code |
| Ferretti et al. [@ferretti2022gnnhls] | TODAES 2022 | GNN for HLS DSE | MachSuite (23 functions, db4hls) | DeepSets | MAPE 2.7 % vs 15.4 % (arXiv:2111.14767 v1, p. 8); fine-tuned ADRS 0.20 vs 0.45 (p. 9) | — |
| HLSyn [@bai2023hlsyn] | NeurIPS Datasets & Benchmarks 2023 | benchmark | — | — | *[unverified]* | data |
| HARP [@sohrabizadeh2023harp] | ICCAD 2023 (DOI 10.1109/ICCAD57390.2023.10323853) | hierarchical graph + transfer | HLSyn | GNN-DSE | prediction loss −12–34 % vs GNN-DSE (p. 2); best design 1.23× / 1.05× (geomean, v1 / v2 kernels) AutoDSE's 25 h result in 1 h, vs 0.99× / 0.79× for GNN-DSE [@sohrabizadeh2023harp, p. 8, Table III] | code |
| ProgSG [@qin2024progsg] | 2024 | code-LLM + GNN surrogate | HLSyn | HARP | **[numbers not transcribed; arXiv:2406.09606 fetched]** | — |

Generalisation is measured explicitly here (held-out kernels), and it is the field's weak point: surrogates are only as good as the HLS-tool runs that confirm them. The honest baseline is non-ML search (AutoDSE, BO) at the same number of HLS-tool calls; time to reach a fixed QoR against it is rarely reported. All results are HLS-report estimates (Merlin/Vitis HLS), not post-implementation QoR.

### 7.7 LLM-based RTL and HLS generation

#### 7.7.1 Benchmarks

| Benchmark | Venue | Size (fetched location) | Check | Reported results |
|---|---|---|---|---|
| VerilogEval v1 [@liu2023verilogeval] | ICCAD 2023 (DOI 10.1109/ICCAD57390.2023.10323812) | 156 HDLBits problems (arXiv:2309.07544, abstract) | simulation vs. reference | — |
| VerilogEval v2 [@pinckney2024revisiting] | TODAES 2024 | same problems + spec-to-RTL, failure classification, in-context learning | simulation | spec-to-RTL pass rate GPT-4o 63%, Llama 3.1 405B 58%, RTL-Coder 6.7B 34%; prompt engineering "remains crucial" (arXiv:2408.11053, abstract) |
| RTLLM [@lu2024rtllm] | ASP-DAC 2024 (DOI 10.1109/ASP-DAC58780.2024.10473904) | 30 designs (arXiv:2308.05345, Sec. 1 l. 50; Table II) | syntax, function, PPA | "self-planning" prompting lets GPT-3.5 "well outperform" plain prompting (l. 106-107) |
| VeriGen [@thakur2024verigen] | TODAES 2024 | custom problem set + test benches | simulation | fine-tuned CodeGen-16B beats GPT-3.5-turbo by 1.1% overall (arXiv:2308.00708, abstract l. 19-20) |
| RTL-Repo [@allam2024rtlrepo] | 2024 | 4098 samples from 1361 repositories (arXiv:2405.17378, Sec. 3, l. 108) | next-line match | not functional |
| CVDP [@pinckney2025cvdp] | 2025 | 783 problems in 13 task categories, agentic and non-agentic | simulation | state-of-the-art models "no more than 34% pass@1" on code generation (arXiv:2506.14074, abstract l. 29-34) |

#### 7.7.2 Models and training

RTLCoder [@liu2024rtlcoder] (LAD 2024, synthetic instruction data) and CodeV [@zhao2024codev] (multi-level summarisation to build instruction data) report VerilogEval and RTLLM gains over open base models; QiMeng-CodeV-R1 [@zhu2025codevr1] trains with rewards checked by execution **[per-model pass@1 figures not transcribed; full texts fetched]**. Because VerilogEval's problems come from the public HDLBits site, training-data contamination is a standing threat; neither VerilogEval text discusses it under that name (grep of both fetched texts for "contamination"/"leak" found nothing).

#### 7.7.3 QoR-aware generation

RTLLM [@lu2024rtllm] includes PPA as a goal: it reports post-synthesis area, power and WNS (Design Compiler) of each generated design, and GPT-4, then GPT-3.5 with self-planning (best in 5, 7 and 5 designs for area, power and timing), do better than the designer-written references (arXiv:2308.05345 v3, Table IV, p. 5); RTLRewriter [@yao2024rtlrewriter] (ICCAD 2024) uses LLMs to optimise existing RTL; HLSPilot [@xiong2024hlspilot] (ICCAD 2024) generates HLS C with tool feedback **[the last two's QoR figures not transcribed; full texts fetched]**. The honest QoR baseline for any of them is the reference implementation through the same synthesis flow and, for HLS, the same C with expert pragmas or AutoDSE.

#### 7.7.4 Verifying generated output

Pass@k on a small test bench overstates correctness: HDLBits-style test benches cover few input sequences. Stronger checks are (a) formal equivalence against a reference (Yosys `equiv`, SymbiYosys, commercial equivalence checkers); (b) assertions generated by an LLM and model-checked, e.g. AssertLLM [@fang2024assertllm], whose assertions themselves need checking; (c) test-bench quality measured by mutation. For a design specified only in prose there is no ground truth, so an LLM verifying its own output is circular unless an independent property set or model is used.

### 7.8 LLM agents for EDA flows

ChipNeMo [@liu2023chipnemo] adapts LLMs to the chip-design domain and reports that ChipNeMo-70B outperforms a strong general model on its in-house tasks, among them EDA script generation (arXiv:2311.00176, abstract, l. 31-37). ChatEDA [@wu2024chateda] (*IEEE TCAD*) drives an EDA flow from natural language through generated scripts. Large circuit models are surveyed in [@chen2024lcm]. None of these compares end-to-end QoR against a tuned flow script at equal compute on a public benchmark; CVDP's agentic tasks [@pinckney2025cvdp] are a first public step.

### 7.9 Cross-cutting comparison

| Area | Strongest honest baseline | Baseline usually reported | Public artifacts | Independent reproduction | Evidence that the gap closes |
|---|---|---|---|---|---|
| ASIC macro placement (RL) | tuned SA, analytical, commercial | human, untuned SA | code yes; pre-training data no | yes, negative [@cheng2023updated] | not established |
| FPGA placement | VPR annealer, analytical | VPR annealer | VTR, DREAMPlaceFPGA | partial | not shown in fetched sources |
| Synthesis recipes | SA/GA/BO at equal ABC calls | `resyn2`, DRiLLS | mostly | rare | modest, on AIG/ABC proxies; hurts out of distribution |
| HLS DSE | AutoDSE / BO at equal tool calls | AutoDSE | yes | shared benchmark (HLSyn) | faster search; distance to the optimum unknown |
| LLM RTL/HLS | reference RTL through the same flow | other LLMs | benchmarks yes | community leaderboards | functional gap shrinking (63% best on VerilogEval v2, ≤34% on CVDP); QoR gap barely measured |
| LLM agents | tuned flow scripts | none / ablations | rare | none | unmeasured |

### 7.10 Open problems

1. **Post-route ground truth for learned placers.** Proxies correlate weakly with final PPA (Cheng et al., Table IX; ChiPBench, abstract). Learned placers should be judged post-route against tuned SA, analytical and commercial baselines, at equal wall-clock time, on public designs.
2. **Equal-budget baselines.** Recipe and DSE papers should report QoR against the number of tool calls for both SA/BO and the learned method; otherwise claims of "fewer evaluations" cannot be interpreted.
3. **Out-of-distribution generalisation.** ABC-RL documents harm from pre-trained agents on novel netlists. A protocol that holds out whole design families is not standard.
4. **Reproducibility norms.** The AlphaChip dispute (Sec. 3) shows that without released pre-training data, weights and evaluation designs, a third party can neither confirm nor refute a claim, and the two sides disagree even about what a faithful reproduction is.
5. **Correctness by proof, not tests.** Generated RTL should be checked by equivalence or model checking against a specification. Benchmark test benches are thin, and the benchmarks themselves are public, so contamination is possible.
6. **QoR of generated hardware.** Few benchmarks (RTLLM's PPA goals among them) measure the area and timing of LLM-generated designs against the reference through the same flow.
7. **FPGA-specific evidence.** Most of this work is ASIC- or AIG-level. Post-implementation FPGA QoR (LUTs, Fmax on a real device) is rarely the metric.

### 7.11 Where an open teaching toolchain fits

An open flow with a byte-exact vendor oracle, deterministic stages and Yosys's equivalence checking provides what this literature most lacks: public designs, post-implementation QoR, equal-budget classic baselines, and formal checks of any generated or optimised netlist. Any ML component added to such a flow should arrive with those comparisons already in place.

## 8. Equivalence and correctness of optimisations: the cost of proving aggressive transformations correct

> Evidence convention. Numbers followed by "(p. N)" or "(Table N, p. N)" were read in the fetched full text
> (copies listed in Appendix A). Statements cited without a page are taken from the paper's
> title/abstract or bibliographic record (metadata checked against Crossref). The few numbers that could not be
> read in a primary source are marked **[unverified]**; they are listed at the end of Appendix A.

### 8.1 Problem and complexity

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

### 8.2 Taxonomy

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

### 8.3 Comparison table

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

### 8.4 What is known

#### 8.4.1 CEC of synthesis output is cheap; size is the only limit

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

#### 8.4.2 SEC is tractable only when the optimiser stays close to the original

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

#### 8.4.3 IC3/PDR improved the typical case, not the worst case

Een et al. found PDR stronger than
interpolation on industrial problems and on the HWMCC'10 benchmarks [@een2011efficient, p. 1; Fig. 11,
p. 7]. It is the engine behind ABC's `pdr`, which SymbiYosys can use. Its runtime is set by the size of the
inductive invariant it must find. After retiming and resynthesis, that invariant has to relate the two state
encodings, so the hard instances described in §8.1 stay hard.

#### 8.4.4 Retiming verification has its own initial-state problem

A register moved forward needs a new initial
value. A register moved backward may have no equivalent initial state [@touati1993computing;
@even1996retiming]. A checker must therefore state which equivalence it proves (from reset, after alignment,
or safe replacement) before its answer means anything [@pixley1992theory; @singhal2001theory].

#### 8.4.5 The price of a verified HLS tool, measured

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
checking exists [@koelbl2009solver], but its own soundness is in question (§8.4.6).

#### 8.4.6 Every stage of the flow has shipped wrong results, and so have the checkers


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

#### 8.4.7 Below the netlist, verification is thin

Packing and P&R-time optimisation change logic, as the Vivado
bugs show, and bitstream generation is trusted without checks. Netlist reconstruction from bitstreams
[@benz2012bil] and open bitstream databases [@f4pga2019prjxray] make a check after bitstream generation
possible. Bitstream equivalence checking is now emerging [@sohanghpurwala2025pvbit]. We found no verified P&R
or bitgen for a commercial FPGA. The closest correct-by-construction work stops at the netlist
[@loow2021lutsig].

### 8.5 Open problems (justified)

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
   each run, for pipelining or memory partitioning. Silinx's translation validation of its scheduling (§8.6) proves the designs it can drive in seconds to
   minutes, but its cost grows with what the scheduler rewrites: a multiplication cut into 18 × 18 ones leaves nothing to
   merge.
4. **P&R and bitstream generation.** Fuzzing found bugs in Vivado's P&R, but Quartus and nextpnr were hard to
   check because of implicit connections [@cosgrove2026finding, pp. 5–6]. There is neither a verified P&R
   nor a routine post-bitstream EC.
5. **Arithmetic after FPGA mapping.** Algebraic methods handle gate-level multipliers, but not LUT, carry-chain
   and DSP mappings, where the polynomial structure is hidden. The same holds earlier, in HLS: the 18 × 18 decomposition of a 32-bit
   multiplication resists the SAT-based validation of §8.6, which algebraic methods might discharge.
6. **The bug rate that remains.** Fuzzing gives lower bounds only: bugs found, not bugs remaining.

### 8.6 Where Silinx fits

Silinx's open toolchain (Yosys, place and route based on nextpnr, its own bitgen) already compares its
bitstreams byte for byte against ISE, which serves as a differential oracle. Its `verify` action proves a
module equivalent to a reference module. Within this review's framework, three additions would be cheap:

1. a CEC (ABC `&cec` or EQY) of the mapped netlist against the AIG before mapping, on every build. Its cost
   is small at FPGA sizes (§8.4.1);
2. SEC only when sequential optimisations are enabled, restricted to signal-correspondence merging so that
   induction completes (§8.4.2);
3. extraction of the netlist back from the bitstream, which is feasible because Silinx owns its bit
   database, followed by a CEC against the packed netlist. This would turn the ISE comparison into a check
   that also covers devices where ISE is not available. Following FuzNet [@cosgrove2026finding], random
   netlists could exercise it.

**Measured: the HLS's scheduling validated per run (2026, this study, #8002).** Phase 7 of the research line checks
Silinx's HLS by translation validation (§8.2), on each design rather than once for the tool. The HDL the HLS makes at a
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

On the six classic kernels, the C of the examples and test designs and the 73 designs of the HLS corpus (§8.7 of the HLS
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


## 9. Cross-cutting synthesis

Read side by side, the seven fronts show the same pattern. This section states it and lists the open problems that
recur across stages. The references are those of §§2–8.

### 9.1 What is known

| Stage | Exact methods: largest instances solved | Benchmark with known optimum | Measured gap of heuristics | Lower bounds at realistic scale |
|---|---|---|---|---|
| HLS scheduling | ILP modulo scheduling proves the optimal II for 179 of 188 loops [@oppermann2019exact]; SDC+SAT on graphs of up to 857 operations [@dai2018sds] | none from production tools | 1–22 % latency when resources bind; Modulo SDC misses the best II on 20 loops | ResMII/RecMII only |
| Logic synthesis and mapping | exact synthesis up to ~5–6 inputs; SAT re-mapping of small windows | LEKO (known optima) and LEKU (known upper bounds), 2007, plain 4-LUTs; EPFL suite best-known LUT-6 results, still improving, no proven optima [@amaru2015epfl; @lsils2026best] | mapping 3–22 % above optimum on LEKO; whole flows ~70× (up to 500×) a constructed solution on LEKU, a lower bound on their gap [@cong2007optimality, pp. 231, 237–238] | depth (FlowMap) only; none for area |
| Placement | ILP/SAT on small windows; ILP for I/O placement | PEKO (2003, ASIC standard cells); T-PEKO (2003, FPGA, optimum under a simplified delay model) | 1.43–2.12× the optimal wirelength on average on PEKO (2003 tools, among them Cadence QPlace) [@chang2004optimality, p. 537], reduced to roughly 20 % by 2005–06 [@cong2007optimality, p. 231]; academic timing-driven placers 10–18 % above the model's optimal delay [@cong2003timing, p. 472]; Xilinx PAR 8.3 % above constructed upper bounds before routing, 4.1 % after [@cong2003timing, p. 477] | relaxations that ignore legality |
| Routing | SAT routability and unroutability proofs on small arrays (1999) [@nam1999satisfiability] | none | PathFinder 2.1–4.6 % above a congestion-free delay bound on ≤512-block devices (1995) [@mcmurchie1995pathfinder, Tabs. 1–2, p. 116] | congestion-free delay bounds only; none congestion-aware |
| Predictability | — | — | HLS tools' own LUT estimates: RAE 99.6–141.2 % (on average 4.5× and up to 40× the actual count) [@dai2018fast, Table III, p. 131], 88–113 % relative RMSE [@makrani2019pyramid]; learned models: RAE 2.6–6.2 % (XGBoost) [@dai2018fast], MAPE 4–11 % (GNNs) [@wu2022gnnhls; @gao2024hierarchical] | none |
| ML for EDA | — | — | tuned SA beat Circuit Training's proxy cost on 17/17 ICCAD04 and 4/6 modern testcases, while Circuit Training had the better TNS on 4/6 and AutoDMP and a commercial placer the best routed wirelength [@cheng2023assessment, pp. 162, 164–165]; its authors answer that pre-training and full compute are required [@goldie2024addendum, p. E10] | — |
| Equivalence | CEC routine; SEC under retiming + resynthesis PSPACE-complete [@jiang2006retiming] | — | — (no gap measured; fuzzing found bugs in commercial P&R and checkers) | — |

### 9.2 Recurring open problems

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

## 10. Position of the Silinx toolchain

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

## 11. Conclusion

After four decades, the FPGA flow still optimises without knowing how far it is from the optimum. Where the
distance has been measured, it ranges from a few per cent (modulo scheduling on most loops, technology mapping
alone) to a factor of two (placement on PEKO in 2003, roughly 20 % three years later) and, against constructed upper
bounds, two orders of magnitude (whole logic-synthesis flows on LEKU, still 150× by rewriting in 2026). Most of those measurements are old, use synthetic
instances (ASIC cells, plain 4-LUTs, a simplified delay model) and isolate one stage. The open problems are benchmarks with known
optima on real devices, end-to-end gap measurements, certified lower bounds, and proofs for what the optimisers
produce. A small, open, oracle-checked toolchain is a suitable laboratory for all four.

## Appendix A. Method per front

The following subsections reproduce each front's search log: queries, sources, inclusion and exclusion criteria,
counts, and the papers that could not be read.

### A.1 High-level synthesis: scheduling, pipelining, allocation, binding and their physical co-optimisation (§2)


Date: 2026-11-28. One reviewer (agent), one session; no paywalled access, no sign-ins.

##### Research question
What is known, with numbers, about the gap between heuristic and optimal (or best-known) solutions in HLS
scheduling/pipelining/binding, between the scheduler's model and the implemented circuit, and between HLS and
hand RTL, on FPGAs (ASIC work only where it is the technique's reference)?

##### Queries (web search, Crossref `query.bibliographic`, arXiv API)
- "Moovac Oppermann modulo scheduling ILP optimal high-level synthesis CASES 2016"
- "Dai Zhang scalable exact scheduling high-level synthesis optimality"
- "Lahti Are we there yet? A study on the state of high-level synthesis TCAD"
- "AutoBridge FPGA 2021 coupling coarse-grained floorplanning HLS frequency"
- "ISDC iterative SDC scheduling feedback downstream logic synthesis"
- "Josipovic dynamically scheduled high-level synthesis FPGA 2018"
- "Canis Brown Anderson Modulo SDC scheduling with recurrence minimization FPL 2014"
- arXiv API: ti:Dynamatic; ti:TAPA; ti:modulo AND ti:scheduling AND ti:HLS; reinforcement learning HLS scheduling
- Crossref bibliographic lookups for 70 candidate titles (force-directed, FAST/ILP, SDC, iterative modulo scheduling,
  Eichenberger–Davidson, Altman–Gao, bipartite binding, REAL/left-edge, LegUp, Bambu, Dynamatic, ScaleHLS, HeteroCL,
  Calyx, CIRCT scheduling, TAPA, mapping-aware scheduling, P&R-directed HLS, RL/GNN scheduling and delay
  prediction, CP scheduling, register-minimising modulo scheduling, HLS surveys).
Snowballing: references of [@oppermann2019exact] §3 (related work), [@dai2018sds] §6, [@dai2019sdsp], [@cheng2020dss].

##### Inclusion / exclusion
- Include: algorithms for HLS scheduling, modulo scheduling, allocation/binding or their joint/physical
  co-optimisation, with an FPGA evaluation, or the ASIC/VLIW origin of a technique used in FPGA HLS; studies that
  measure heuristic vs optimal, model vs implementation, or HLS vs hand RTL; tools whose scheduler is the baseline of
  such studies; surveys used for snowballing.
- Exclude: pure DSE/pragma-tuning papers without a scheduling component (except ScaleHLS/HeteroCL as context);
  software-pipelining papers for CPUs not used by HLS; GPU/CGRA mapping; papers whose metadata could not be checked.
- Numbers are reported only from full texts read here (page/table given); abstract-only claims are marked
  [abstract], others [unverified].

##### Counts
- Candidates identified: ~70 (search results + snowballing).
- Excluded after screening titles/metadata: ~27 (off-topic hits, CGRA/GPU, wrong matches from Crossref).
- Included and cited: 42 (all with DOI checked on Crossref; one arXiv).
- Full texts read (PDF, pdftotext): 10 — Dai et al. 2018 (SDS), Dai & Zhang 2019 (SDS+), Oppermann et al. 2016
  (CASES) and 2019 (TRETS), Guo et al. 2021 (AutoBridge), Ye et al. 2024 (ISDC), Ye et al. 2022 (ScaleHLS, arXiv),
  Cheng et al. 2020, Josipović et al. 2021 (CSM), Xu et al. 2026 (arXiv). Copies in `fetched-hls/`. Second pass: TAPA 2023
  (arXiv:2209.02663 v1). Third pass (local PDF): chi2021tapa (arXiv:2009.11389 v2). Fourth pass (local PDFs, read in
  full): lahti2019there (TCAD 2019), chen2019drl (ICCAD 2019), josipovic2021csm. Fifth pass (local PDFs, read in
  full): rau1996ims, cong2006sdc, tan2015mappingaware, nane2016survey, josipovic2018dss, dai2018fast (the duplicate key
  dai2018qor unified on it), sittel2018regmin, ustun2020delay, desouzarosa2021nisdc, canis2014modulosdc; Oppermann 2019's
  locators corrected (Table 4 is on 8:17, the 77-II quote on 8:19).
- Metadata only (paywalled or not retrieved): the remaining 32, including Paulin & Knight 1989, Hwang et al. 1991,
  Huang et al. 1990, Kurdahi & Parker 1987, Eichenberger & Davidson
  1997, Altman & Gao 1998, Kuchcinski 2003, Zheng et al. 2014, Li et al. 2015,
  LegUp 2011, Bambu 2021, TAPA 2021, Calyx 2021.
- Could not read: dblp and
  Semantic Scholar APIs refused automated access (bot wall, rate limit), so Crossref was the only metadata source.

##### Threats to validity
Single reviewer; English only; search-engine coverage; the gap numbers rest on a few groups' benchmark suites
(CHStone, MachSuite) and academic flows (LegUp, Nymble, XLS); no commercial-tool gap measurement exists to compare.

- Added after review: Zhang and Liu, ICCAD 2013 (Crossref, DOI 10.1109/ICCAD.2013.6691121); IEEE Xplore gave no abstract and no open copy was found [unverified]. Locators of dai2018sds, lahti2019there and dai2018fast converted to printed pages; Modulo SDC's −32 % re-read: circuit wall-clock time, cycles × period (canis2014modulosdc p. 6).

### A.2 Logic synthesis and technology mapping: how far from optimal? (§3)


##### Search
- **Web search queries:**
  - `LEKO LEKU optimality study FPGA logic synthesis Cong Minkovich gap`
  - `Ling Singh Brown "FPGA technology mapping: a study of optimality" DAC 2005`
  - `Haaswijk Soeken exact synthesis DAG topology families`
  - `Reichl Slivovsky SAT-based exact synthesis of subcircuits`
- **Author publication list (snowballing):** people.eecs.berkeley.edu/~alanmi/publications/ (ABC: rewriting, mapping, priority cuts, WireMap, resubstitution, don't-cares, exact synthesis).
- **Benchmark records:** github.com/lsils/benchmarks (the README and best_results/README.md, "Best LUT-6 Implementations - 2026").
- **Semantic Scholar Graph API:** `paper/search/match?query=<title>` and `paper/DOI:<doi>` for every bib entry's title, year, venue, DOI and authors. Several DOIs in the first draft were wrong and have been corrected.
- **Venues covered:** DAC, ICCAD, DATE, ASP-DAC, IWLS, FPGA, TCAD, TRETS, AAAI, SAT, arXiv.

##### Inclusion criteria
- **Included:** multilevel AIG optimisation, don't-cares and resubstitution, exact synthesis, K-LUT mapping, optimality and gap studies, and recipe selection. FPGA first; ASIC work only as the reference for a technique (exact delay, DRiLLS).
- **Excluded:** approximate synthesis; standard-cell mapping on its own; ML internals (another section covers them).

##### Full texts read (pdftotext, grepped for every number; in sota/fetched-logic/)
cong2007 (eScholarship), dac06_rwr, tcad06_map, iccad05_map, iccad07_map, trets09_wmap, date12_lut, aspdac18_satlut, tcad24_acd, tcad25_resub, date05_satdc, fpga09_mfs, tech05_fraigs, iwls20_sim/arXiv 2007.02579, date20_rwr, riener22, tcad20_exact (two copies), iccad17_eds, fiser09, drills, boils, flowtune, openabc, arXiv 2310.07846 (DAG orchestration), arXiv 1804.05714 (Yu et al.), eSLIM (LIPIcs), AAAI'23 QBF, EPFL README and best_results.

Fourth pass (local PDFs, read in full): ling2005optimality (DAC 2005: its 67% is a building block, Table 2; the benchmark circuits gain 4% in total, at most >9%, Table 1: corrected), cong1992flowmap (ICCAD 1992), chen2004daomap, mishchenko2006improvements (the FPGA'06 version; the TCAD'07 pages stay), haaswijk2018sat.

Third pass (local PDF): cong2007optimality read in full again; its page locators corrected (Table III p. 7, LEKU p. 2 and p. 9). neto2019lsoracle read in full (local PDF).

**Total: 28 full texts and 2 benchmark pages.**

##### Counts
- **References in logic.bib:** 48, all cited in logic.md.
  - Metadata checked through the Semantic Scholar API or the paper's own first page: 46.
  - Software and repository citations (Yosys, the EPFL best-results page): 2.
- **Numbers verified against a page of the full text:** every figure in logic.md except the following.
  - **Abstract only:** none since the fourth pass (Ling 2005 and Haaswijk DAC'18 read in full). The 63.43% is confirmed in the TCAD'20 full text (p.11).
  - **As cited in another paper:** area mapping is NP-hard (Farrahi), both via Calvino 2025 p.1 and Mishchenko 2006 p.7; DAOmap's 29% fewer LUTs, via Cong 2007 p.7.
- **Cited for the technique only, no number taken (full text not read):** cong1995cutmap, cong1999cutenum, chen2004daomap, manohararajah2006heuristics, safarpour2006efficient, lin2022novelrewrite, possani2018unlocking, riener2019onthefly, haaswijk2018deep, zhu2020exploring, kabanets2000circuit, brayton1984logic, brayton2010abc, farrahi1994complexity.

##### Unreadable
- Farrahi (IEEE, paywalled).
- Kojevnikov et al., SAT 2009: the author PDF did not download. The paper was dropped from the bib.

- Added after review: ROVER (Coward, Drane, Constantinides, TCAD 2024; Crossref): arXiv:2406.12421 fetched, its abstract used. Cong and Minkovich's locators converted to printed pages (TCAD 26(2), pp. 230-240).

### A.3 Packing, clustering and placement: how far from optimal? (§4)


Date: 2026-11-28. Two passes. 50 references.

##### Queries
- Web search: "DREAMPlaceFPGA arXiv analytical placement FPGA GPU"; "Chang Cong Xie Optimality and scalability study of existing placement algorithms PEKO".
- Crossref bibliographic queries (metadata checking) for 30 titles: VPR, T-VPlace, T-VPack, PEKO (ASP-DAC 2003, TCAD 2004), timing PEKO (ICCAD 2003), HeAP, Titan, VTR 7/8, AAPack, RippleFPGA, UTPlaceF/2.0, GPlace, elfPlace, DREAMPlaceFPGA, ISPD 2016/2017 contests, Circuit Training, its assessment, RLPlace, FPGA congestion ML.
- Semantic Scholar API (abstracts) by DOI for elfPlace, VTR 8, RLPlace, Cheng et al. 2023.

##### Sources read (full text or abstract)
- Full text: Chang, Cong, Xie, ASP-DAC 2003 (author PDF, pdftotext): abstract and Tables 3–6 headings.
- Presentation slides: DREAMPlaceFPGA, ASP-DAC 2022 (aspdac.com PDF).
- Abstracts: elfPlace, VTR 8, RLPlace, OpenPARF (arXiv), DREAMPlaceFPGA-MP (via search summary), Cheng et al. 2023.
- Downloads kept in sota/fetched-placement/ and scratchpad (pdftotext only).

##### Third pass (local PDFs, read in full)
- chang2004optimality (TCAD 2004), cong2003timing (ICCAD 2003, T-PEKO), li2019elfplace (ICCAD 2019), rajarathnam2022dreamplacefpga (ASP-DAC 2022; the slides' figures replaced by the paper's Table II), liang2021amfplacer (ICCAD 2021), elgammal2022rlplace (TCAD 2022).

##### Fourth pass (local PDFs, read in full)
- betz1997vpr (FPL 1997), marquardt2000timing (FPGA 2000; its 42% is a post-route speed increase: corrected), chang2003optimality (ASP-DAC 2003), murray2013titan (FPL 2013), yang2016ispd, yang2017ispd, pui2016ripplefpga, li2017utplacef, li2018utplacef2, pattison2016gplace, mirhoseini2021graph (Nature 2021), cheng2023assessment (ISPD 2023), murray2020vtr (TRETS 2020; the duplicate key murray2020vtr8 unified on it). The Titan TRETS 2015 numbers stay [unverified].

##### Second pass
- nextpnr source read via GitHub API/raw: common/place/{placer1,placer_heap,placer_static}.cc headers and code, common/kernel/command.cc options, each architecture's arch.cc (defaultPlacer/availablePlacers).
- Full text (pdftotext): OpenPARF (arXiv 2306.16665), DREAMPlaceFPGA-MP (arXiv 2311.08582), AMF-Placer (ICCAD 2021, author PDF), AMF-Placer 2.0 (arXiv 2210.08682; read in full again from the local PDF, second pass), Pan-Halpin-Ren timing-driven placement chapter (UT Austin PDF).
- Crossref metadata for 30 more titles (SimPL, ePlace, RePlAce, DREAMPlace, NTUplace3, Kraftwerk2, RPack, MLCAD 2023, ISPD 2006, Learn to Place, logic duplication, placement-driven mapping, retiming placement, Brenner legalisation, Caldwell end-case placers, SAT routing).

##### Not readable / not read
- HeAP and Titan TRETS full texts; Vivado UG904 (the PDF supplied in the second pass was another document); nextpnr docs (docs/heap.md returned 404; placer list unverified). cadlab.cs.ucla.edu and every eecg.utoronto.ca / janders host refused connection (HeAP, Titan FPL/TRETS, VPR, T-VPlace, T-VPack, VTR 8, RLPlace author PDFs); scispace/typeset copies of T-PEKO and HeAP returned HTML only; core.ac.uk 403. HeAP and Titan TRETS numbers are therefore from search-engine abstracts and tagged [unverified]. UTPlaceF, RippleFPGA, GPlace and the ISPD 2016/17 contest papers were not obtained in the first pass (ACM/IEEE paywall; RippleFPGA CUHK archive copy failed); they were read in full in the fourth pass (above), and their numbers now cite pages.

##### Inclusion criteria
FPGA packing/placement works with quantitative QoR against a stated baseline; ASIC works only as the reference for a technique or for optimality measurement (PEKO); peer-reviewed or arXiv; open-source tool documentation for nextpnr.

##### Counts
Bib entries: 50 (46 with DOI checked via Crossref or the fetched source; 4 flagged in `note`). Full text read: 7 papers + nextpnr source; abstracts: 6. Numbers in placement.md not traced to a read source are tagged [unverified].

- Added after review: Hagen, Huang and Kahng (DAC 1995), Cong, Romesis and Xie (ISPD 2003), Kahng and Reda (ISPD 2005), Kahng and Mantik (ISQED 2002): metadata from Crossref; the ACM pages refused (403), IEEE Xplore returned no abstract, and no open copy was found, so they are cited by title only [unverified]. PEKO's later 20 % and mPL's 24 % read in cong2007optimality, p. 231; T-PEKO's PAR figures (8.3 %, 4.1 %, PAR sometimes better than the constructed upper bounds) in cong2003timing, p. 477; PEKU's ratios in chang2004optimality, p. 537. cong2003timing's locators converted to printed pages (pp. 472-478).

### A.4 FPGA routing: negotiated congestion, exact methods and the optimality gap (§5)


Date: 2026-11-28. Reviewer: one agent session; time-boxed, so the search is targeted, not fully exhaustive.

##### Queries
- Web search: "RWRoute open source timing-driven router UltraScale+ TRETS speedup Vivado"; "FPGA'24 runtime-first routing contest results winners speedup over RWRoute"; "Gort Anderson SAT PathFinder hybrid FPGA routing unroutable proof"; "VTR 8 router run-time wirelength critical path delay VTR 7"; "Rubin DeHon timing-driven pathfinder pathology"; "nextpnr router2 algorithm"; "Corolla GPU-accelerated FPGA routing".
- Semantic Scholar batch (28 DOIs/arXiv ids) for metadata; title search for 20 further topics (rate-limited: only 1 returned results).
- Crossref for volume/issue/pages of 10 entries.
- Snowballing: from PathFinder, SDR, RWRoute, contest pages and DiffRouter's related work.

##### Sources fetched (full text, read with pdftotext, in `fetched-routing/`)
- PathFinder, McMurchie–Ebeling FPGA'95 (TU Darmstadt course copy): Sec. 4.1–4.2, Tables 1–3.
- Nam–Sakallah–Rutenbar FPGA'99: Sec. 6, Table 1.
- Rubin–DeHon FPGA'11: abstract, Table 1.
- Shen–Luo–Xiao TPDS 2019 (Corolla journal version): abstract, Sec. 6, Fig. 9.
- Hoo–Kumar ParaDRo FPGA'18: abstract, Table 1, Figs. 15–19.
- Moctar–Lemieux–Brisk TCAD 2015: abstract.
- nextpnr `common/route/router2.cc` header (raw GitHub); nextpnr FAQ.
- Abstracts / pages: AIR, CRoute, RWRoute (first half), VTR 8 (first half) via Semantic Scholar; Zang et al. and DiffRouter on arXiv; FPGA'24 contest results and scoring; Wu–Tsukiyama–Marek-Sadowska abstract (UCSB lab page).
- Read in full (third pass, local PDFs): murray2020air (ASP-DAC 2020), alawieh2020high (ASP-DAC 2020). Fourth pass: rubin2011timing (FPGA 2011), murray2020vtr (TRETS 2020, Article 9; the snippet tag removed), gort2010deterministic, gort2012accelerating, maarouf2018machine, lee2002timing (ISPD 2002; it relaxes the timing constraints, not exclusivity: corrected).
- Not retrieved: Gort–Anderson FPL'11 and TVLSI'13 (author host refused or timed out, three tries with --max-time 120), VTR 8 author PDF (connection refused), RWRoute full text (ACM 403; no arXiv copy found), Zhou et al. 2020, ML congestion papers other than Alawieh et al. Their numbers stay marked as snippets in the text.

##### Metadata checks
All 42 entries with a DOI checked against Crossref (search and works API) or Semantic Scholar batch; three wrong recalled DOIs corrected (Rubin–DeHon, Fung et al., Lee–Wong is ISPD 2002 not TCAD 2003); Gort–Anderson "combined" is TVLSI 2013. dblp blocked the client (bot check).

##### Criteria
Inclusion: FPGA routing algorithms, exact formulations, convergence/quality studies, routability prediction, contests; ASIC only as reference (ISPD 2018). Exclusion: pure architecture studies, ASIC global routing beyond the reference.

##### Counts
- Records identified: ~80; screened: 52; included: 42 bib entries.
- Numbers from full text with section/table: 6 papers; from fetched abstracts: 7; from secondary snippets (flagged): VTR 8, RWRoute, Zhou 2020.

- Added after review: Fraisse et al., FPGA 2016 (DOI 10.1145/2847263.2847342, Crossref); the ACM page refused (403) and no open copy or abstract was found, so it is cited without numbers [unverified]. PathFinder's figures (2.1/4.7 %, 4.6/12.6 %, 3.5 %) re-read in a fresh fetch of the course copy: Sec. 4.1–4.2, Tables 1–3, printed p. 116.

### A.5 Predictability and early QoR estimation (§6)


**Date:** 2026-11-28. **Scope:** FPGA early estimation (HLS resource/timing/power, congestion, timing, wirelength, uncertainty, datasets); ASIC only as reference (PRIMAL, Barboza, Guo, CircuitNet). RL placement and LLM RTL generation excluded (other section), ML used for prediction included.

**Venues targeted:** DAC, ICCAD, DATE, ASP-DAC, MLCAD, FPGA, FPL, FCCM, ICFPT, TCAD, TRETS, TODAES, ESL, NeurIPS D&B, arXiv.

**Queries run (web search, 2026-11-28):**
1. `HLSyn benchmark dataset HLS design space exploration arXiv Bai`
2. `Dai "Fast and Accurate Estimation of Quality of Results in High-Level Synthesis with Machine Learning" FCCM 2018`
3. `GNN high-level synthesis QoR prediction IronMan Pyramid DB4HLS arXiv`
4. `Zhao "routing congestion prediction" FPGA high-level synthesis DATE 2019 machine learning accuracy`
5. `DB4HLS database high-level synthesis design space exploration Ferretti Pilato`
6. `Pyramid Makrani FPL 2019 ensemble learning HLS timing resource prediction accuracy`
7. `Ustun "Accurate Operation Delay Prediction for FPGA HLS Using Graph Neural Networks" ICCAD 2020 error`

**Fetched (curl + pdftotext, saved in fetched-predictability/):** full texts of arXiv 1907.12952 (Pyramid), 1905.03852 (Zhao), 2401.08696 (Gao), 2201.06848 (Wu GNN-HLS), 2101.00587 (DB4HLS), 2111.08848 (GNN-DSE), 2102.08138 (IronMan), whose numbers are now cited with their page or table. Also: Dai et al. FCCM 2018 full text (author PDF; Table III read verbatim); arXiv abstracts of IronMan (2102.08138), Gao et al. (2401.08696), ForgeHLS (2507.03255). Search-result abstracts/summaries for HLSyn, DB4HLS, Pyramid, Zhao et al., Ustun et al.

**Snowballing:** backward from Gao et al. 2024 (IronMan, Pyramid as report-feature baselines) and ForgeHLS (HLSyn, DB4HLS); forward from Dai 2018 (Pyramid, IronMan, GNN-HLS). Classic Rent's-rule and analytical models added from known literature.

**Inclusion:** predicts a post-synthesis/placement/route metric of an FPGA design (or is the ASIC reference for such a method), or provides a labelled dataset for it; peer-reviewed or arXiv. **Exclusion:** predictors for software/GPU; RL/LLM generators without a prediction contribution.

**Verification levels:** numbers cite a page or table of a full text read; [abstract] marks a number from the abstract or the authors' summary only; [unverified] one not checked in this session (the marks [T] and [A] of the first draft were converted). Eight works reached [T]. A follow-up pass should fetch the full texts of Ustun 2020, HARP, PowerGear, HL-Pow, Maarouf 2018, Alawieh 2020 and the DSE transfer papers to fill the error column. **Bibliography check:** every DOI was resolved through the Crossref API (title, year, first authors compared); 9 wrong DOIs were corrected from Crossref searches (LOSTIN, HGBO-DSE, Koios, Pistorius, PowerGear, Stroobandt, Mahapatra, Kannan, Lam 2008 moved to FPL). Unresolved: IronMan's GLSVLSI DOI (arXiv URL kept, DOI removed), Fang and Rose FPGA 2008 (DOI did not resolve; marked). Author lists beyond the first three are not checked.

**Second pass (coordinator's request):** fetched full texts of PowerGear (arXiv 2201.10114), HL-Pow (2009.00871), Painting on Placement (1904.07077), ForgeHLS (2507.03255), HLSyn (NeurIPS D&B PDF), and 2404.14754. Not available as open full text and left [unverified]: HARP (ICCAD 2023), LAMDA (FCCM 2019), Alawieh et al. (ASP-DAC 2020), Maarouf et al., COMBA, FlexCL, HLScope+, Lin-Analyzer (no arXiv versions found via the arXiv API; IEEE/ACM paywalled).

**Dedicated uncertainty search:** U1 arXiv API `abs:conformal AND abs:"high-level synthesis"` (0 hits); U2 `abs:uncertainty AND abs:"high-level synthesis"` (4 hits, none a calibrated QoR predictor); U3 `abs:uncertainty AND abs:FPGA AND abs:"design space exploration"` (0); U4 web search `uncertainty quantification Bayesian HLS QoR prediction FPGA design space exploration Gaussian process confidence` (found Prospector, GP-based BO; no calibration study). Result: no FPGA/HLS QoR work reports calibrated intervals or coverage.

**No independent reproduction** of any headline number was found.

**Third pass (local PDFs):** read in full: makrani2019pyramid, lin2022powergear, zhao2019congestion (arXiv:1905.03852 v1; the abstract's 6.71 % / 10.05 % are Table IV's MedAE), yu2019painting (arXiv:1904.07077 v1), sohrabizadeh2021autodse (arXiv:2009.14381 v2, the extended version; the FPGA 2021 metadata not checked against it), fang2008rent (a University of Toronto MASc thesis by Wei Mark Fang, not an FPGA 2008 paper: bib corrected). The PDF supplied for amd2024vitis was another paper (HLSPilot), so its wording stays [unverified].

**Fourth pass (local PDFs):** read in full: sohrabizadeh2023harp (ICCAD 2023), ustun2019lamda (FCCM 2019; its tool is Intel Quartus Pro, not Vivado: corrected), alawieh2020high (ASP-DAC 2020; the duplicate key alawieh2020gan unified on it; its map-accuracy tables not transcribed), martin2021effective (MLCAD 2021). maarouf2018congestion unified on maarouf2018machine (same work).

**Fifth pass (local PDFs):** read in full: dai2018fast (FCCM 2018; Table III's XGBoost range for LUT/FF corrected to 2.5–6.2 %), ustun2020delay (ICCAD 2020), maarouf2018machine (FPL 2018), murray2020vtr (the key murray2020vtr8 unified on it).

### A.6 Machine learning applied to EDA optimisation: claims, baselines and optimality gaps (§7)


- Date: 2026-11-28.
- Scope and inclusion: work that uses ML to optimise or generate designs: macro placement, FPGA placement, synthesis recipes, HLS DSE, RTL/HLS generation, LLM agents, verification of generated output. FPGA first; ASIC where it is the reference (AlphaChip). Pure QoR prediction is excluded (another section).
- Venues covered: Nature, CACM, ISPD, DAC, ICCAD, ASP-DAC, DATE, FPGA, TCAD, TODAES, NeurIPS, ICML, ICLR, LAD, arXiv.
- Search: seeded from the AlphaChip debate (Mirhoseini 2020/2021; Cheng-Kahng ISPD 2023 and TCAD; Markov; Goldie et al.'s reply), then backward snowballing from their reference lists and from VerilogEval v2 / RTLLM / ABC-RL / GNN-DSE, and forward from them to 2025 (CVDP, CodeV-R1). Title queries ran against the arXiv API (`search_query=ti:...`) and Crossref (`query.bibliographic`). dblp returned no JSON, and Semantic Scholar was rate-limited (429).
- Metadata: arXiv IDs checked with the arXiv export API (fetched-ml/arxiv.xml); DOIs found and checked with Crossref. Corrections made: titles of RTLCoder, CodeV, CodeV-R1 and AssertLLM; ChatEDA's first author (Wu); the title and venue of Chen 2024; ABC-RL's arXiv ID (2401.12205); Bulls-Eye's DOI (10.1109/TCAD.2022.3226668, TCAD 2023; it has no arXiv preprint); HARP's DOI (10.1109/ICCAD57390.2023.10323853); AutoDSE's DOI (FPGA 2021); the ISPD 2023 and CACM DOIs. Not checked: FlowTune (Crossref did not match), the MLCAD contest repository, AMD UG904's ML section, the NYT URL, the Circuit Training repository's title.
- Full texts: 28 arXiv PDFs in fetched-ml/, converted with `pdftotext -layout` and read with grep and sed. Each number in ml.md cites the arXiv ID and its section, table or line in that text.
- Unreachable (left [unverified] with the reason): Yu 2018 (paywalled, no preprint found); AutoDSE, HLSyn (not fetched); the MLCAD contest and Vivado's ML strategies (not fetched); the press coverage.
- Fetched but not transcribed: the per-design tables of Cheng et al., BOiLS, ProgSG, RTLCoder, CodeV, CodeV-R1, RTLRewriter and HLSPilot.
- Counts: 49 references; 19 marked [unverified] or [not transcribed]; about 30 quantitative or quoted claims anchored to a fetched location.
- Read in full (second pass, local PDFs): chowdhury2023bullseye (arXiv:2204.02368 v1), neto2022flowtune (arXiv:2202.07721 v2), ferretti2022gnnhls (arXiv:2111.14767 v1), geng2024efficientplace (ICML 2024), lu2024rtllm (arXiv:2308.05345 v3), sohrabizadeh2021autodse (arXiv:2009.14381 v2, the extended version of the FPGA 2021 paper). Third pass (local PDFs, read in full): elgammal2022rlplace (TCAD 2022; the duplicate key elgammal2021rlplace unified on it), neto2019lsoracle (ICCAD 2019), sohrabizadeh2023harp (ICCAD 2023), rajarathnam2022dreamplacefpga (ASP-DAC 2022). The PDF supplied for amd2024ug904 (then amd2023ug904) was another document, so it stays [unverified]; the newspaper item first listed was dropped; markov2024cacm's PDF is the arXiv version, so the CACM metadata is not checked. Fourth pass (local PDFs, read in full): mirhoseini2021graph (Nature 594, pp. 207–212), goldie2024addendum (Nature 634, pp. E10–E11), cheng2023assessment (ISPD 2023, pp. 158–166); the Nature full-text marker closed.

- Marks without a reason in §7: the MLCAD 2023 contest results and UG904 (not fetched), Yu et al. DAC 2018 (paywalled), HLSyn (not fetched). AutoDMP (ISPD 2023; metadata from Crossref): abstract read on Semantic Scholar, the ACM PDF refused (403); its routed-wirelength result is taken from Cheng et al., Sec. 5.1.

### A.7 Equivalence and correctness of optimisations: the cost of proving aggressive transformations correct (§8)


##### Scope
FPGA synthesis and implementation flows. ASIC work is included only where it is the reference, as in the
CEC and SEC algorithms.

Included:
- combinational and sequential equivalence checking, retiming verification, and the model-checking engines
  used for SEC;
- HLS translation validation and verified HLS;
- verified synthesis;
- fuzzing of synthesis, HLS, P&R and equivalence checkers;
- open formal tooling;
- checks at the bitstream level.

Excluded: property checking of user designs when it is not tied to an optimisation.

##### Sources and queries (2026-11-28)
- **Crossref REST API** (`api.crossref.org/works`, `query.bibliographic`). It checked every DOI and found the
  correct DOI by title. Queries:
  - "sequential equivalence checking" with retiming / resynthesis / structural similarities / safe
    replacement;
  - "combinational equivalence checking" with SAT / incremental / parallel;
  - "translation validation high-level synthesis"; "scheduling verification high-level synthesis";
  - "verified Verilog compiler"; "fuzzing high-level synthesis"; "place-and-route engines bugs";
  - "bitstream equivalence checking"; "column-wise verification multipliers";
  - "property directed reachability".
- **dblp** and **Semantic Scholar** were attempted. Semantic Scholar returned HTTP 429 and dblp returned
  nothing parseable, so Crossref was used instead.
- **arXiv API** (au:Herklotz): no relevant entries.
- **Full texts.** The ACM DL returned HTML instead of PDFs, so the authors' copies were used:
  - J. Wickerson's page: `verismith_fpga20`, `fuzzingHLS`, `vericert_oopsla21`, `vericert_pldi24`,
    `vericertfun`, `fuzzing_pnr`, `equifuzz`;
  - A. Mishchenko's page: `iccad06_cec`, `iccad08_seq`, `fmcad11_pdr`, `cav10_abc`, `tcad19_cec`,
    `tech05_fraigs`, `date24_seq`, `tcad25_seq`;
  - the EQY README on GitHub.

  The PDFs were converted with `pdftotext -layout`, and only the needed passages were extracted by regex,
  with the page taken from the form-feed index. Copies are in `fetched-equivalence/`. Nothing in it was
  executed.
- **Snowballing.** The reference list of Mishchenko 2008 [12, 13] showed that the PSPACE-completeness
  result is Jiang & Brayton, TCAD 2006. Jiang & Hung, ICCAD 2007, is the inductive method. The draft had
  credited the PSPACE result to Jiang & Hung, and this is now corrected. The related work of Equifuzz and
  FuzNet led to Lutsig, the HLS fuzzing poster and the P&R study. Crossref's neighbours of Jiang & Hung led
  to Liveris 2009 and Kahne 2005.

##### Inclusion criteria
A work is included if it is peer reviewed, or is the documentation of a tool in use, and if it contributes
one of: a method, a complexity result, a tool, or an empirical study of bugs about the correctness of
synthesis or implementation transformations.

##### Corrections from the first draft
- **Wrong DOIs fixed** (Crossref resolved them to other papers): van Eijk, Jiang & Hung, Mishchenko 2008,
  Baumgartner 2006, AQUILA, Touati, Koelbl, Ritirc, Du 2021, Mony, Pixley, Even, Singhal.
- **Placeholders dropped:** simfuzz, bit2netlist, ziener, chockler.
- **Keys renamed** to firstauthorYEARword: `sheeran2000checking`, `even1996retiming`, `singhal2001theory`,
  `ritirc2017column`, `herklotz2024hyperblock`, `herklotz2021formal`, `herklotz2020finding`,
  `kaufmann2020incremental`, `yang2011finding`, `aagaard1993verifying`.
- **Fake BAUM/min-area retiming entry removed** (`baumgartner2001min`).

##### Added (34 new references)
The ones that matter most: `jiang2006retiming`, `jiang2007inductive`, `liveris2009complete`,
`kahne2005retiming`, `kuehlmann2001transformation`, `mishchenko2008recording`, `case2007automated`,
`possani2020parallel`, `goldberg2001using`, `zhang2003validating`, `karfa2008equivalence`,
`pardalos2022resource`, `pardalos2024who`, `cosgrove2026finding`, `loow2021lutsig`,
`marakkalage2024scalable`, `sohanghpurwala2025pvbit`, `kaufmann2020incremental`. The bibliography now has 64
entries, all cited.

##### Read in full (local PDFs)
- kundu2010translation (TCAD 2010), loow2021lutsig (CPP 2021).

##### What remains unverified
- The bibliographic metadata of every DOI entry was checked against Crossref. The full text was read for 16
  entries (marked `note = {read: ...}` in the bib).
- Every number in the text comes from a full text that was read, with its page. No number is marked
  [unverified].
- Claims cited without a page come from the title and abstract record only. The papers concerned:
  - Jiang & Hung 2007 (its full text could not be obtained);
  - Jiang & Brayton 2006 (cited through Mishchenko 2008, p. 1);
  - Kundu 2008/2010, Karfa 2008, Chouksey 2019/2020, Koelbl 2009;
  - Baumgartner 2006, Kuehlmann 2001, Mony 2005, Kahne 2005, Liveris 2009;
  - Lutsig, PV-Bit, BIL;
  - the arithmetic-verification papers.
- The Equifuzz bug counts are inconsistent inside the paper itself (abstract on p. 1 against the
  contributions on p. 2). Both counts are reported.
- `een2011efficient` has no DOI in Crossref, so its URL is given. Its page range 125–134 comes from memory
  and is to be checked.
- `sohanghpurwala2025pvbit` lists only its first author.
