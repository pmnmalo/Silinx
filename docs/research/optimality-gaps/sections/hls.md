# High-level synthesis: scheduling, pipelining, allocation, binding and their physical co-optimisation

*Section of the review "Optimality gaps in automatic synthesis and optimisation for FPGAs". Method, queries and
counts: `hls-method.md`. Bibliography: `hls.bib`. Convention: a number is given only when it was read in a fetched
full text, with its page or table (PDF page "p." unless the article's own pagination is named); a statement taken from
an abstract or a search-engine summary only is marked [abstract]; one not checked at all is marked [unverified].*

## 1. Problem definition and complexity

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

## 2. Taxonomy

### 2.1 Heuristic schedulers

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

### 2.2 Exact methods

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

### 2.3 Dynamic scheduling

Dynamatic [@josipovic2018dss; @josipovic2021csm; @xu2026mlir] avoids the static schedule altogether: operations
fire on handshake tokens (elastic/dataflow circuits), which wins when control flow or memory dependences are
unpredictable, at the cost of area. Hybrid static/dynamic scheduling [@cheng2020dss] keeps static islands inside a
dynamic circuit. Here "optimality" moves from the schedule to buffer placement and sizing, typically an MILP
[@josipovic2021csm, p. 10].

### 2.4 Learned and data-driven methods

Learning enters HLS in two places: (a) as a scheduler policy — a deep-reinforcement-learning list scheduler
[@chen2019drl] — and (b) as a cost model that replaces the delay/area estimates the exact and heuristic schedulers
both rely on: QoR estimation from HLS reports [@dai2018fast] and GNN-predicted operator delays after mapping
[@ustun2020delay]. Design-space exploration of pragmas (unroll, pipeline, partition) over a front-end IR is the
domain of ScaleHLS [@ye2022scalehls; @ye2022scalehlsdac], HeteroCL [@lai2019heterocl] and polyhedral approaches
[@pouchet2013polyhedral]; it is outside the scheduling core but can move end-to-end QoR far more than the scheduler does (§4.4).

### 2.5 HLS–physical co-optimisation

The schedule fixes the pipeline depth that the physical design must then close. Coarse-grained co-optimisation
couples HLS with floorplanning: AutoBridge [@guo2021autobridge] assigns each dataflow task to a device slot (2×N
grid of a multi-die FPGA) by iterative bipartitioning (an ILP per split) and pipelines every slot-crossing FIFO,
balancing latency so throughput is unchanged; TAPA [@chi2021tapa; @guo2023tapa] generalises it into a task-parallel
framework. Fine-grained co-optimisation feeds placement/routing or logic-synthesis results back into scheduling
[@zheng2014prhls; @tan2015mappingaware; @ye2024isdc]. Calyx [@nigam2021calyx] and CIRCT expose an IR in which
these passes can be composed.

## 3. Comparison table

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

## 4. What is known about the optimality gaps

### 4.1 Non-pipelined resource-constrained scheduling: the gap exists, it is small on average, and it is visible only when resources bind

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

### 4.2 Modulo scheduling: the heuristic is optimal for most loops, with a heavy tail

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

### 4.3 The model–reality gap: a hypothesis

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
implementation delivers; no study has measured both gaps on the same designs (open problem 2 of §9). An exact scheduler on an inexact model is exact only in name.

### 4.4 The end-to-end gap to hand RTL

Lahti et al. [@lahti2019there] surveyed 46 papers and 118 applications and conclude that hand RTL still has better
QoR on average while HLS takes about a third of the development time [@lahti2019there, p. 898]; per metric, HLS is clearly
inferior in performance and execution time, less so in latency and maximum frequency, and uses 41 % more basic FPGA
resources than RTL on average [@lahti2019there, p. 901]. ScaleHLS's speedups of up to 768.1× and
3825.0× (p. 1) are relative to an *unoptimised* HLS baseline and measure the value of directive/loop transformation,
not a gap to an optimum. Cheng et al. [@cheng2020dss, p. 1] quantify the static–dynamic trade-off (74 % of the area
savings and 135 % of the performance benefit), showing that the scheduling *paradigm* moves QoR far more than
scheduler optimality within one paradigm.

### 4.5 Binding and joint formulations

There is no modern, open, large-scale measurement of the gap of binding heuristics (left-edge, bipartite matching
[@huang1990bipartite]) against exact joint scheduling+binding with multiplexer and wiring cost on FPGA. The ILP for
modulo scheduling with register binding [@sittel2018regmin] and CP formulations [@kuchcinski2003constraints] exist,
but their reported instance sizes and gaps were not verifiable here [unverified]. On FPGAs, where a 2:1 multiplexer
costs a LUT per bit, sharing a cheap adder is usually a loss, so the relevant objective (LUTs after mapping) differs
from the classical ASIC objective (functional-unit count), and classical binding optimality results do not transfer.

## 5. Open problems, justified by the table

1. **Exact scheduling on a post-mapping cost model.** The table's exact methods (Moovac, SDS, SDS+) optimise
   cycle counts on pre-characterised delays; the largest QoR wins (ISDC −28.5 % registers, AutoBridge +102 % Fmax)
   come from better models or physical coupling, not search (in unrelated experiments: a hypothesis, §4.3). An exact or bounded-gap scheduler whose objective is the
   post-LUT-mapping delay and area (a joint scheduling/technology-mapping formulation in the spirit of
   [@tan2015mappingaware]) is open.
2. **Lower bounds for the hard tail.** Exact modulo scheduling now proves optimality for ≈ 95 % of benchmark loops
   (179/188 [@oppermann2019exact]); the remainder are the largest loops, where ILP times out and the heuristic is
   better [@oppermann2016moovac]. Tight, cheap II and schedule-length lower bounds (beyond the ResMII/RecMII bound)
   that certify a heuristic's result on these loops are missing.
3. **Benchmarks of commercial tools against proven optima.** Every gap number in §4.1–4.2 is measured on an academic
   flow (LegUp, Nymble) with CHStone/MachSuite and simplified resource models. A public set of scheduling instances
   exported from production tools (with their real operator libraries and memory port models), with proven optima, is
   needed to know the gap of Vitis HLS, Catapult or Bambu [@ferrandi2021bambu]; the TU Darmstadt/Kassel graphs used by
   [@dai2019sdsp] are a seed.
4. **Joint scheduling + binding + interconnect at FPGA cost.** No row of the table measures the binding gap at
   modern scale; FPGA multiplexer costs make the classical ASIC results inapplicable (§4.5).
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

## 6. Relevance to Silinx

Silinx's own HLS (C/C++ to HDL) sits in the small-device, area-constrained regime where §4.1 shows the exact–heuristic
gap re-appears (resource-bound schedules), and where §4.3 shows the delay model of the target (Spartan-3E LUT4,
iCE40, ECP5) matters more than search. For a teaching tool, an exact scheduler of the SDS/Moovac kind is feasible at
the sizes of course designs (tens to hundreds of operations: SDS solves 857 operations in 0.01 s [@dai2018sds, Table
1]) and would let the tool *show* the proven optimum and the heuristic's gap, a pedagogical use no production tool
offers.

## 7. Measured: Silinx HLS against an exact scheduler (#6625)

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
   and limit. This matches §4.1 and §4.2: on real programs at default settings resources rarely bind, and the gap in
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
