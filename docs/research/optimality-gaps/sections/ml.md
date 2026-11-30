# Machine learning applied to EDA optimisation: claims, baselines and optimality gaps

> Verification convention. Every quantitative claim cites its fetched source and location (arXiv identifier, version where it matters, and line-located section, table or page of the `pdftotext` text kept in `fetched-ml/`). Claims that could not be checked against a fetched full text are marked **[unverified: reason]** and should not be relied on. Bibliographic metadata were checked against the arXiv API and Crossref (see `ml-method.md`).

## 1. Problem framing

The other sections of this review measure optimality gaps of classic algorithms: the distance between what a synthesis, placement or routing tool returns and a lower bound or the best known solution. Machine learning (ML) enters this picture in three roles, each with its own notion of a gap:

1. **ML as the optimiser**: reinforcement learning (RL) placing macros, an agent choosing a logic-synthesis recipe, a surrogate model steering an HLS design-space exploration (DSE). The question is whether the learned method gets closer to the best known solution, or gets there faster, than a well-tuned classic search (simulated annealing (SA), analytical placement, Bayesian optimisation (BO), a commercial tool) **at equal compute**.
2. **ML as the generator**: large language models (LLMs) writing RTL or HLS C. The first gap is functional (does the code pass a test bench, or an equivalence check?); only then comes a quality-of-results (QoR) gap against a reference design.
3. **ML as the flow operator**: LLM agents that call EDA tools, read reports and edit scripts. The gap is end-to-end QoR and the reliability of the loop.

QoR *prediction* (surrogates of timing, congestion, area) is the subject of another section and appears here only inside an optimiser.

Three questions organise the section: **generalisation** (does a model trained on some designs help on unseen ones?), **honest baselines** (tuned annealer, modern analytical placer, current commercial tool, equal runtime), and **reproducibility and verification** (code, data and weights released; independent reproduction; generated output formally checked).

## 2. Taxonomy

| Axis | Classes |
|---|---|
| Task | macro placement / floorplanning; FPGA placement; logic-synthesis recipe search; HLS pragma DSE; RTL/HLS code generation; RTL optimisation; assertion generation; agentic flow control |
| Paradigm | on-policy RL (policy gradient, PPO, A2C); offline RL / decision transformers; MCTS + learned prior; supervised surrogate + search (GNN + heuristic/BO); LLM prompting, fine-tuning, RL from execution feedback |
| What generalises | nothing (per-design online learning: a learned heuristic search); pre-trained encoder + fine-tuning; zero-shot policy |
| Baseline class | random / greedy; default script (`resyn2`); untuned SA; tuned SA / GA / BO at equal evaluations; analytical (RePlAce, DREAMPlace); commercial tool; human expert |
| Evaluation | proxy (HPWL, density, congestion); post-route PPA; AIG node count / mapped area-delay; HLS-report latency and resources; functional pass@k; formal equivalence |

## 3. RL for macro placement: the AlphaChip case

### 3.1 The claim

Mirhoseini, Goldie et al. posted the method in 2020 [@mirhoseini2020chip] and published it in *Nature* in 2021 [@mirhoseini2021graph]. An agent places macros one by one on a gridded canvas; standard cells are placed by a force-directed method; the reward is a weighted proxy of wirelength, density and congestion; a graph-neural-network encoder pre-trained on many blocks is reused, which the authors present as the source of transfer. The preprint claims placements "in under 6 hours" that are superhuman or comparable to human experts on accelerator netlists (arXiv:2004.10746, abstract l. 38 and Sec. 1 l. 93, fetched). The *Nature* version states that "in under six hours" the method generates floorplans "superior or comparable to those produced by humans in all key metrics" (p. 207) [@mirhoseini2021graph]. The 2024 addendum names the method AlphaChip and answers the reproduction debate: pre-training "significantly improves its speed, reliability, and placement quality", and a checkpoint pre-trained on 20 TPU blocks is released; training to convergence with the paper's resources (16 workers, each with 1 GPU and 32 RL environments on 10 CPUs) is presented as required; and clustering without the initial placement from physical synthesis does not degrade a TPU-v6 block (Table 1) (p. E10) [@goldie2024addendum]. In their 2024 reply, Goldie, Mirhoseini and Dean state that AlphaChip was used for "three additional generations of TPU" (arXiv:2411.10053, Fig. 1 caption, l. 58, fetched) [@goldie2024thatchip]. The code was released as *Circuit Training* [@circuittraining2021].

### 3.2 The independent assessment

Cheng, Kahng, Kundu, Wang and Wang (ISPD 2023, DOI 10.1145/3569052.3578926; updated version in *IEEE TCAD*, arXiv:2302.11014 v3) [@cheng2023assessment; @cheng2023updated] re-implemented the missing pieces openly [@macroplacement2023], built a stronger SA baseline using go-with-the-winners and multithreading, released sub-10 nm testcases (TSMC 7 nm Ariane, ASAP7), and used a commercial place-and-route tool's post-route PPA as the "true reward" (abstract, fetched). They compared CT-Scratch (Circuit Training from scratch), CT-AC (fine-tuning the released AlphaChip checkpoint), CT-Ours (fine-tuning their own pre-trained checkpoint), SA, RePlAce and a commercial macro placer (Sec. IV, fetched). Findings in the fetched text:

- "SA outperforms CT-Scratch" (Sec. V, l. 677);
- the proxy cost optimised in Circuit Training "correlates weakly with final post-route PPA metrics" (Kendall rank correlations, Table IX; conclusion);
- scalability of Circuit Training and the benefit of its pre-training "remain unconfirmed" (abstract);
- it "remains an open research question whether classical meta-heuristic methods will continue to stay ahead of data-hungry AI/ML methods" (conclusion).

The ISPD 2023 version reports per-testcase numbers: on the 17 ICCAD04 testcases RePlAce beats SA and SA beats Circuit Training in proxy cost on all 17, and SA beats it in HPWL on 16 (Table 6, p. 164); its conclusion adds that SA gives a better proxy cost on 4 of 6 modern testcases, that human experts outperform Circuit Training on the large macro-heavy BlackParrot and MemPool, and that a poor initial placement degrades routed wirelength by up to 10% (p. 165) [@cheng2023assessment]. The per-testcase tables of arXiv:2302.11014 v3 are not transcribed here.

### 3.3 The "False Dawn" critique and the reply

Markov's "The False Dawn" (arXiv:2306.09633 v10; a shorter version in *Communications of the ACM*, DOI 10.1145/3676845) [@markov2023falsedawn; @markov2024cacm] argues that the Nature paper "withheld critical methodology steps along with most inputs" (abstract, l. 17), that two separate evaluations found the RL method behind human designers, SA and commercial software and slower, and that in a 2023 open research contest "RL methods weren't in top 5" (abstract, l. 24). Goldie, Mirhoseini and Dean reply (arXiv:2411.10053, Sec. 1, l. 26-34) that the ISPD 2023 study "did not pre-train the RL method", used "20x fewer RL experience collectors and half as many GPUs", "did not train to convergence" and "evaluated on test cases that are not representative of modern chips". The TCAD update of Cheng et al. responds by evaluating fine-tuning from the released AlphaChip checkpoint and from their own pre-trained one (Sec. IV of v3, fetched), and still finds the benefit of pre-training unconfirmed (abstract). Press coverage of the dispute, including an employment dispute at Google, exists [@nyt2022google] **[unverified: newspaper paywalled; cited only as the existence of coverage]**.

Stated neutrally: (a) the original claims rest on proprietary TPU blocks and an unreleased pre-training corpus; (b) open replications on public designs with post-route PPA have not shown the RL method beating strong SA, analytical or commercial baselines; (c) the original authors dispute that those replications ran the method as intended; (d) no third party has evaluated it on the original TPU blocks. The gap this method closes relative to strong classic baselines is therefore **not established on public evidence**.

### 3.4 Later learning-based macro placers

- **MaskPlace** (NeurIPS 2022) [@lai2022maskplace]: on its illustrative example it reports HPWL 0.83 × 10^7 with 0% overlap, against 3.45 × 10^7 for the Nature method's "Graph Placement" and 1.04 × 10^7 (8.06% overlap) for DREAMPlace (arXiv:2211.13382, Fig. 1 caption, l. 65-67, fetched).
- **ChiPFormer** (ICML 2023, offline decision transformer) [@lai2023chipformer]: "significantly better placement quality while reducing the runtime by 10×" on 32 circuits, quality normalised HPWL on ISPD05 (arXiv:2306.14744, abstract and Fig. 1, l. 40-48, fetched).
- **WireMask-BBO** (NeurIPS 2023) [@shi2023wiremask]: three "simple" black-box optimisers (random search, BO, a (1+1)-EA) over a wire-mask-guided greedy decoder were "sufficient for the superior performance over previous methods" (arXiv:2306.16844 v3, Sec. 4, l. 402-409, fetched). The decoder, not the learning, carries much of the gain.
- **EfficientPlace** (ICML 2024, MCTS + local policy) [@geng2024efficientplace, p. 1].
- **ChiPBench** [@wang2024chipbench]: 20 circuits (CPU, GPU, microcontrollers), six AI-based placers run through the full physical flow; intermediate surrogate metrics "frequently reveal a substantial misalignment" with final PPA (arXiv:2407.15026 v2, abstract, p. 1, fetched).

Most of these works report HPWL proxies on ISPD 2005-style benchmarks rather than post-route PPA against a tuned commercial flow; ChiPBench and Cheng et al. are the exceptions, and both find that proxy wins do not carry over.

## 4. ML in FPGA placement

FPGA placement uses a discrete, heterogeneous grid, and its classic baselines are strong and open: VPR's annealer, and analytical placers.

- **RLPlace** (Elgammal, Murray, Betz, *IEEE TCAD* 2022, DOI 10.1109/TCAD.2021.3109863) [@elgammal2022rlplace] learns, inside VPR's annealer, which perturbation (move type) to propose. Its baseline is the tuned annealer itself, which makes it one of the few honest comparisons in this area: on Titan23 it cuts CPU time 2.5× at quality comparable to VTR 8, or improves wirelength by 8 % (high CPU budget) to 26 % (low budget) at equal CPU time [@elgammal2022rlplace, p. 2532].
- **DREAMPlaceFPGA** (ASP-DAC 2022, DOI 10.1109/ASP-DAC52403.2022.9712562) [@rajarathnam2022dreamplacefpga] uses a deep-learning *toolkit* (GPU autodiff) for analytical placement, not learning. It is listed because it is often mistaken for ML placement.
- The **MLCAD 2023 FPGA macro-placement contest** [@mlcad2023contest] and Vivado's ML-based implementation strategies [@amd2023ug904] **[unverified: contest results and the vendor documentation were not fetched]**.

There is no FPGA counterpart to the AlphaChip claim, and no fetched evidence of learning closing an optimality gap in FPGA placement.

## 5. ML for logic-synthesis recipes

ABC optimises an And-Inverter Graph (AIG) through a sequence of transformations (balance, rewrite, refactor, resub…), which makes recipe search a black-box sequencing problem.

| Work | Venue | Method | Benchmark | Baseline | Reported result (fetched location) | Artifacts |
|---|---|---|---|---|---|---|
| Yu et al. [@yu2018developing] | DAC 2018 | CNN classifier over random flows | — | random flows | **[unverified: paywalled]** | — |
| LSOracle [@neto2019lsoracle] | ICCAD 2019 | classifier chooses AIG/MIG per partition | EPFL | ABC | ASIC (ASAP 7 nm) area-delay product −6.87 % on average (up to −10.26 %) vs AIG and −2.70 % (up to −6.27 %) vs MIG [@neto2019lsoracle, p. 1] | code |
| DRiLLS [@hosny2020drills] | ASP-DAC 2020 | A2C agent over ABC transforms; area under a delay constraint | EPFL | exploration methods incl. expert scripts | QoR improved "by an average of 13%" (arXiv:1911.04021, abstract, l. 25-29) | code |
| OpenABC-D [@chowdhury2021openabcd] | dataset 2021 | 870,000 AIGs from 1500 synthesis runs of 29 open designs | — | — | arXiv:2110.11292, abstract l. 29-30, Sec. 1 l. 72 | data, code |
| BOiLS [@grosnit2022boils] | DATE 2022 | Bayesian optimisation over sequences | EPFL | RL (DRiLLS), GA | **[numbers not transcribed; arXiv:2111.06178 fetched]** | code |
| FlowTune [@neto2022flowtune] | TCAD 2022 | multi-armed bandit over flows | EPFL | `resyn2` and others | outperforms hand-crafted and ML-explored flows in QoR, orders of magnitude faster than ML approaches (arXiv:2202.07721 v2, abstract; no headline figure) | code |
| Bulls-Eye [@chowdhury2023bullseye] | TCAD 2023 | few-shot predictor + active search | OpenABC-D | SA, DRiLLS | 2x–10x run-time improvement and better QoR than state-of-the-art ML (arXiv:2204.02368 v1, abstract) | code |
| ABC-RL [@chowdhury2024abcrl] | ICLR 2024 | MCTS + pre-trained policy, weighted by the netlist's novelty | MCNC, EPFL, ISCAS | MCTS, MCTS + learning, Mirhoseini-style agent | up to 24.8% geometric-mean ADP improvement over SOTA and up to 9× less runtime at iso-QoR (arXiv:2401.12205, Sec. 1, l. 196-199) | code |

Two lessons recur. First, the honest baseline for recipe search is not `resyn2` but a tuned black-box search (SA, GA, BO) with the same number of ABC calls. Second, ABC-RL states that "for netlists that differ significantly from those in the training dataset, pre-trained agents hurt by diverting search towards suboptimal recipes", and down-weights the learned policy on novel designs (arXiv:2401.12205, Sec. 3, l. 177-186). This is the field's own evidence of weak out-of-distribution generalisation. All gains are measured on AIG nodes or ABC-mapped area-delay, not on post-implementation FPGA QoR.

## 6. ML for HLS pragma DSE

| Work | Venue | Method | Benchmark | Baseline | Result (fetched location) | Artifacts |
|---|---|---|---|---|---|---|
| AutoDSE [@sohrabizadeh2021autodse] | FPGA 2021 (DOI 10.1145/3431920.3439464) | bottleneck-guided coordinate search, no ML | MachSuite, Rodinia (Merlin) | manual Merlin pragmas; S2FA, lattice-traversing DSE, GP-based BO | 19.9× over one CPU core and 0.93× the manual designs (geomean, 1.1 h) [@sohrabizadeh2021autodse, p. 18]; 3.6× / 4.3× / 17.9× over S2FA / lattice / BO [@sohrabizadeh2021autodse, p. 19, Table 5] | code |
| GNN-DSE [@sohrabizadeh2022gnndse] | DAC 2022 (DOI 10.1145/3489517.3530409) | GNN + MLP surrogate on a program graph, then search; database seeded by AutoDSE | MachSuite / Polybench | AutoDSE | DSE speedups of 18×/26×/350× on gesummv/bicg/2mm, kernels not in the training set (arXiv:2111.08848, Sec. 5, l. 663 and Fig. 11) | code |
| Ferretti et al. [@ferretti2022gnnhls] | TODAES 2022 | GNN for HLS DSE | MachSuite (23 functions, db4hls) | DeepSets | MAPE 2.7 % vs 15.4 % (arXiv:2111.14767 v1, p. 8); fine-tuned ADRS 0.20 vs 0.45 (p. 9) | — |
| HLSyn [@bai2023hlsyn] | NeurIPS Datasets & Benchmarks 2023 | benchmark | — | — | **[unverified: not fetched]** | data |
| HARP [@sohrabizadeh2023harp] | ICCAD 2023 (DOI 10.1109/ICCAD57390.2023.10323853) | hierarchical graph + transfer | HLSyn | GNN-DSE | prediction loss −12–34 % vs GNN-DSE (p. 2); best design 1.23× / 1.05× (geomean, v1 / v2 kernels) AutoDSE's 25 h result in 1 h, vs 0.99× / 0.79× for GNN-DSE [@sohrabizadeh2023harp, p. 8, Table III] | code |
| ProgSG [@qin2024progsg] | 2024 | code-LLM + GNN surrogate | HLSyn | HARP | **[numbers not transcribed; arXiv:2406.09606 fetched]** | — |

Generalisation is measured explicitly here (held-out kernels), and it is the field's weak point: surrogates are only as good as the HLS-tool runs that confirm them. The honest baseline is non-ML search (AutoDSE, BO) at the same number of HLS-tool calls; time to reach a fixed QoR against it is rarely reported. All results are HLS-report estimates (Merlin/Vitis HLS), not post-implementation QoR.

## 7. LLM-based RTL and HLS generation

### 7.1 Benchmarks

| Benchmark | Venue | Size (fetched location) | Check | Reported results |
|---|---|---|---|---|
| VerilogEval v1 [@liu2023verilogeval] | ICCAD 2023 (DOI 10.1109/ICCAD57390.2023.10323812) | 156 HDLBits problems (arXiv:2309.07544, abstract) | simulation vs. reference | — |
| VerilogEval v2 [@pinckney2024revisiting] | TODAES 2024 | same problems + spec-to-RTL, failure classification, in-context learning | simulation | spec-to-RTL pass rate GPT-4o 63%, Llama 3.1 405B 58%, RTL-Coder 6.7B 34%; prompt engineering "remains crucial" (arXiv:2408.11053, abstract) |
| RTLLM [@lu2024rtllm] | ASP-DAC 2024 (DOI 10.1109/ASP-DAC58780.2024.10473904) | 30 designs (arXiv:2308.05345, Sec. 1 l. 50; Table II) | syntax, function, PPA | "self-planning" prompting lets GPT-3.5 "well outperform" plain prompting (l. 106-107) |
| VeriGen [@thakur2024verigen] | TODAES 2024 | custom problem set + test benches | simulation | fine-tuned CodeGen-16B beats GPT-3.5-turbo by 1.1% overall (arXiv:2308.00708, abstract l. 19-20) |
| RTL-Repo [@allam2024rtlrepo] | 2024 | 4098 samples from 1361 repositories (arXiv:2405.17378, Sec. 3, l. 108) | next-line match | not functional |
| CVDP [@pinckney2025cvdp] | 2025 | 783 problems in 13 task categories, agentic and non-agentic | simulation | state-of-the-art models "no more than 34% pass@1" on code generation (arXiv:2506.14074, abstract l. 29-34) |

### 7.2 Models and training

RTLCoder [@liu2024rtlcoder] (LAD 2024, synthetic instruction data) and CodeV [@zhao2024codev] (multi-level summarisation to build instruction data) report VerilogEval and RTLLM gains over open base models; QiMeng-CodeV-R1 [@zhu2025codevr1] trains with rewards checked by execution **[per-model pass@1 figures not transcribed; full texts fetched]**. Because VerilogEval's problems come from the public HDLBits site, training-data contamination is a standing threat; neither VerilogEval text discusses it under that name (grep of both fetched texts for "contamination"/"leak" found nothing).

### 7.3 QoR-aware generation

RTLLM [@lu2024rtllm] includes PPA as a goal: it reports post-synthesis area, power and WNS (Design Compiler) of each generated design, and GPT-4, then GPT-3.5 with self-planning (best in 5, 7 and 5 designs for area, power and timing), do better than the designer-written references (arXiv:2308.05345 v3, Table IV, p. 5); RTLRewriter [@yao2024rtlrewriter] (ICCAD 2024) uses LLMs to optimise existing RTL; HLSPilot [@xiong2024hlspilot] (ICCAD 2024) generates HLS C with tool feedback **[the last two's QoR figures not transcribed; full texts fetched]**. The honest QoR baseline for any of them is the reference implementation through the same synthesis flow and, for HLS, the same C with expert pragmas or AutoDSE.

### 7.4 Verifying generated output

Pass@k on a small test bench overstates correctness: HDLBits-style test benches cover few input sequences. Stronger checks are (a) formal equivalence against a reference (Yosys `equiv`, SymbiYosys, commercial equivalence checkers); (b) assertions generated by an LLM and model-checked, e.g. AssertLLM [@fang2024assertllm], whose assertions themselves need checking; (c) test-bench quality measured by mutation. For a design specified only in prose there is no ground truth, so an LLM verifying its own output is circular unless an independent property set or model is used.

## 8. LLM agents for EDA flows

ChipNeMo [@liu2023chipnemo] adapts LLMs to the chip-design domain and reports that ChipNeMo-70B outperforms a strong general model on its in-house tasks, among them EDA script generation (arXiv:2311.00176, abstract, l. 31-37). ChatEDA [@wu2024chateda] (*IEEE TCAD*) drives an EDA flow from natural language through generated scripts. Large circuit models are surveyed in [@chen2024lcm]. None of these compares end-to-end QoR against a tuned flow script at equal compute on a public benchmark; CVDP's agentic tasks [@pinckney2025cvdp] are a first public step.

## 9. Cross-cutting comparison

| Area | Strongest honest baseline | Baseline usually reported | Public artifacts | Independent reproduction | Evidence that the gap closes |
|---|---|---|---|---|---|
| ASIC macro placement (RL) | tuned SA, analytical, commercial | human, untuned SA | code yes; pre-training data no | yes, negative [@cheng2023updated] | not established |
| FPGA placement | VPR annealer, analytical | VPR annealer | VTR, DREAMPlaceFPGA | partial | not shown in fetched sources |
| Synthesis recipes | SA/GA/BO at equal ABC calls | `resyn2`, DRiLLS | mostly | rare | modest, on AIG/ABC proxies; hurts out of distribution |
| HLS DSE | AutoDSE / BO at equal tool calls | AutoDSE | yes | shared benchmark (HLSyn) | faster search; distance to the optimum unknown |
| LLM RTL/HLS | reference RTL through the same flow | other LLMs | benchmarks yes | community leaderboards | functional gap shrinking (63% best on VerilogEval v2, ≤34% on CVDP); QoR gap barely measured |
| LLM agents | tuned flow scripts | none / ablations | rare | none | unmeasured |

## 10. Open problems

1. **Post-route ground truth for learned placers.** Proxies correlate weakly with final PPA (Cheng et al., Table IX; ChiPBench, abstract). Learned placers should be judged post-route against tuned SA, analytical and commercial baselines, at equal wall-clock time, on public designs.
2. **Equal-budget baselines.** Recipe and DSE papers should report QoR against the number of tool calls for both SA/BO and the learned method; otherwise claims of "fewer evaluations" cannot be interpreted.
3. **Out-of-distribution generalisation.** ABC-RL documents harm from pre-trained agents on novel netlists. A protocol that holds out whole design families is not standard.
4. **Reproducibility norms.** The AlphaChip dispute (Sec. 3) shows that without released pre-training data, weights and evaluation designs, a third party can neither confirm nor refute a claim, and the two sides disagree even about what a faithful reproduction is.
5. **Correctness by proof, not tests.** Generated RTL should be checked by equivalence or model checking against a specification. Benchmark test benches are thin, and the benchmarks themselves are public, so contamination is possible.
6. **QoR of generated hardware.** Few benchmarks (RTLLM's PPA goals among them) measure the area and timing of LLM-generated designs against the reference through the same flow.
7. **FPGA-specific evidence.** Most of this work is ASIC- or AIG-level. Post-implementation FPGA QoR (LUTs, Fmax on a real device) is rarely the metric.

## 11. Where an open teaching toolchain fits

An open flow with a byte-exact vendor oracle, deterministic stages and Yosys's equivalence checking provides what this literature most lacks: public designs, post-implementation QoR, equal-budget classic baselines, and formal checks of any generated or optimised netlist. Any ML component added to such a flow should arrive with those comparisons already in place.
