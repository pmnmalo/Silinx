# Predictability and early QoR estimation

*Section of the review "Optimality gaps in automatic synthesis and optimisation for FPGAs". Verification marks: **[T]** number read in the fetched full text at the table/page given; **[A]** number read in the fetched abstract or the authors' own summary only; **[unverified]** not checked against a fetched source in this review. Every number below is self-reported by the authors unless said otherwise; none has been independently reproduced to our knowledge.*

## 1. The problem

Every optimisation in an FPGA flow decides on a *prediction* of what a later stage will produce. HLS schedules operations against delay estimates of operators that do not yet exist as LUTs; HLS design-space exploration (DSE) ranks pragma configurations by a resource and latency report produced minutes into a flow that takes hours; a placer trades wirelength for timing before routing tells it what the delays are; a floorplanner commits to a region before knowing its congestion. The *optimality gap* of the whole flow is therefore bounded below by the *prediction gap*: a DSE that finds the true Pareto front of a wrong model returns a non-Pareto design, and a scheduler that over-estimates delay inserts registers it did not need.

Three quantities define the problem:

1. **Fidelity** — the error of an early estimate against the post-route ground truth, for each metric (LUT, FF, DSP, BRAM, achieved clock period, latency, routing congestion, power).
2. **Rank fidelity** — whether the estimate orders design alternatives correctly, which matters more for DSE than absolute error (a constant bias is harmless; a rank inversion is not).
3. **Calibration** — whether the estimator knows when it is wrong (confidence intervals, out-of-distribution detection).

The literature has concentrated almost entirely on (1), reported (2) occasionally through ADRS (average distance to reference set) in DSE papers, and barely touched (3).

## 2. How large the gap is: tool estimates vs post-route

The best-documented measurement is still Dai et al. [@dai2018fast]. On 1,300 samples from 65 designs (CHStone, MachSuite, S2CBench plus video kernels), each run through Vivado HLS and the full implementation flow at clock targets of 1, 2, 3, 5 and 10 ns on four 7-series devices, the HLS tool's own resource report had a *relative absolute error* (RAE, defined as |ŷ−y| / |y−ȳ|, i.e. normalised by the spread of the ground truth, not by y itself) of **141.2 % (LUT), 84.3 % (FF), 22.1 % (DSP), 14.9 % (BRAM) on the XC7Z020**, and 99.6–112.5 % (LUT) on the Artix-7, Kintex-7 and Virtex-7 parts **[T, Table III, p. 3]**. The paper notes HLS-estimated LUT counts that were "on average 4.5x and up to 40x" the actual ones even for designs without BRAM, attributing the gap to the additive estimation model's blindness to logic synthesis and LUT mapping **[T, p. 3]**. The abstract states the headline as 125 % (LUT) and 98 % (FF) **[A]**. Pyramid [@makrani2019pyramid] reports a comparable picture on 90 benchmarks with Vivado HLS 2017.2: average HLS estimation error (relative RMSE) of 91.7 % / 23.6 % (resource / timing) on Artix-7, 112.5 % / 28.1 % on Kintex-7 and 88.4 % / 17.2 % on Virtex-7 **[T, arXiv:1907.12952 Table I]**.

Two observations follow. First, DSP and BRAM are almost "free" to predict (they are inferred from explicit operators and arrays), while LUT and FF, which carry the effect of logic optimisation and packing, are where the error is. Second, the error of the tool is not only noise: it is a systematic over-estimate, so a calibrated linear correction already recovers part of it — but Dai et al. show the linear Lasso model is still at 9–20 % RAE where the non-linear XGBoost reaches 0.1–6.2 % **[T, Table III]**.

The same gap exists for timing at the operator level: Vivado HLS's characterised operator delays ignore the mapping of operator chains onto DSP cascades and carry chains; Ustun et al. [@ustun2020delay] report a **72 % reduction in RMSE** of operation-delay prediction over Vivado HLS with a GNN **[A]** (slides: 3.97 → 1.12 RMSE **[unverified]**). LegUp [@canis2013legup] and Vitis HLS [@amd2024vitis] both document that their reported "estimated clock" is pre-synthesis and that the post-route figure must be obtained from implementation **[unverified wording]**.

## 3. Taxonomy

| Axis | Classes |
|---|---|
| **Stage predicted from** | source (C/C++, IR) · post-HLS report/RTL · post-synthesis netlist · post-placement · during routing |
| **Stage predicted to** | post-synthesis · post-placement · post-route (the only ground truth that matters for timing and congestion) |
| **Metric** | resource (LUT/FF/DSP/BRAM) · latency/throughput (cycles) · achieved clock period / slack · routing congestion / routability · power · wirelength |
| **Method** | analytical/model-based · classical ML on report features · GNN on CDFG/IR/netlist · image-based CNN/GAN on placement · transfer/meta learning · LLM/hybrid embeddings |
| **Use** | stand-alone estimate · surrogate inside DSE · cost term inside an optimiser (scheduler, placer) · design-closure tool-parameter tuning |
| **Uncertainty** | none (point estimate) · ensemble variance · Bayesian/GP posterior · conformal intervals |

## 4. Analytical estimators

Before ML, performance and resource models were built from the IR: Aladdin [@shao2014aladdin] simulates a dynamic data-dependence graph to estimate power-performance of accelerators pre-RTL; Lin-Analyzer [@zhong2016lin] estimates latency from instrumented traces; COMBA [@zhao2017comba] and FlexCL [@wang2017flexcl] give closed-form latency/resource models for pragma configurations and OpenCL kernels; HLScope+ [@choi2017hlscope] adds memory-system effects; Koeplinger et al. [@koeplinger2016automatic] combine analytical area models with small learned corrections. Prost-Boucle et al. [@prostboucle2014fast] perform DSE under resource constraints with a fast internal estimator. These models are reported at single-digit to ~20 % latency error on their chosen kernels **[unverified]**, are fast (milliseconds), and are interpretable, but they all *inherit the HLS tool's own resource model* and therefore its LUT/FF blindness. Their latency predictions are generally much better than their resource predictions because cycle counts are determined by the schedule, which the model replicates, whereas LUT counts are determined by logic synthesis, which it does not.

## 5. Machine-learned HLS QoR estimators

**Report-feature models.** Dai et al. [@dai2018fast] extract 87 features from the HLS report (target and achieved clock, operator bit-width statistics, resource estimates, etc.) and train Lasso, ANN and XGBoost, single- and multi-task; XGBoost is best (RAE 0.1–10.0 % across resources and devices) **[T, Table III]**. Pyramid [@makrani2019pyramid] stacks LR, ANN, SVM and RF models (individually 14–23 % average error: LR 23 %, ANN 14 %, SVM 19 %, RF 15 % **[T, arXiv:1907.12952, p. 5, Table III]**) into an ensemble trained on Minerva-optimised targets, reporting 3.5–6.3 % average error across the three families for resource and timing (Pyramid-TP 6.3 %/3.8 % on Artix-7; Pyramid-TPA 4.7–4.9 %) **[T, arXiv:1907.12952, table "Average error of Pyramid estimations"]**. Both need the HLS step to run first; they remove only the logic-synthesis-to-route part of the flow.

**Graph models on the CDFG/IR.** Wu et al. [@wu2022gnnhls] benchmark GNN architectures for post-implementation prediction directly from the program graph, without running HLS; their best knowledge-rich PNA-R reaches MAPE 7.06 % DSP, 4.02 % LUT, 5.78 % FF, 5.39 % CP on DFGs and 8.95 / 10.27 / 11.22 / 5.81 % on CDFGs **[T, arXiv:2201.06848, main results table]** — the CDFG (control-flow) case is clearly harder. IronMan [@wu2021ironman] embeds a GNN predictor (GPP) in an RL-driven DSE and reports LUT MAPE of 7.4 % (synthetic DFGs) and 9.2 % (real-case DFGs) against Vivado HLS's 122.4 % and 92.2 %, and an average reduction of the HLS error by **10.9× (resources) and 5.7× (timing)** **[T, arXiv:2102.08138 §5, Fig. 5 text]**; IronMan-Pro [@wu2023ironmanpro] extends it to multi-objective DSE. Gao et al. [@gao2024hierarchical] build a hierarchical source-to-post-route GNN (loop-level then function-level) and report post-route errors below 10 %: lowest 8.54 % latency, 6.94 % DSP, 9.99 % FF, 9.65 % LUT, on applications from CHStone/PolyBench, and a DSE ADRS of 6.91 % **[T, arXiv:2401.08696 Table III and §V]**. Ustun et al. [@ustun2020delay] apply a GNN at the operator level to correct delay estimates fed back into scheduling — one of the few works where the prediction is *used inside* the optimiser and measured by its downstream effect.

**DSE surrogates.** GNN-DSE [@sohrabizadeh2022gnndse] trains a GNN surrogate on Merlin-compiler designs to replace HLS runs in AutoDSE [@sohrabizadeh2021autodse]; HARP [@sohrabizadeh2023harp] adds hierarchical augmentation for robustness. Earlier, Liu and Carloni [@liu2013learning] used random-forest surrogates with transductive sampling for DSE; Mahapatra and Schafer [@mahapatra2014mlcad] used ML inside simulated annealing; Kuang et al. [@kuang2023hgbo] combine hierarchical GNN and Bayesian optimisation. Schafer and Wang's survey [@schafer2020survey] classifies the DSE surrogates and notes that most are evaluated against HLS *reports*, not post-route results — the very quantity Dai et al. show to be wrong by ~100 % for LUTs. This is the central methodological weakness of the DSE literature: an ADRS measured against HLS-report Pareto fronts measures agreement with a biased oracle.

**Transfer and meta-learning.** Kwon and Carloni [@kwon2020transfer] transfer DSE models across applications with a shared feature space; Bai et al. [@bai2022crossplatform] use meta-learning to adapt GNN predictors to new kernels with few samples. A later work reports, on HLSyn when moving to a new toolchain version, a 2.38× performance improvement over AutoDSE and 5.75× sample efficiency **[unverified: second-hand via search summary]**. Transfer across *tool versions* and *devices* — not only across kernels — is the practical requirement and is rarely evaluated.

## 6. Power estimation

HL-Pow [@lin2020hlpow] learns power from HLS-level features with activity from simulation; its best model (a CNN) reaches 4.67 % (24.03 mW) mean absolute error, measured against on-board power **[T, arXiv:2009.00871 §V]**. PowerGear [@lin2022powergear] uses a heterogeneous edge-centric GNN on the HLS graph and estimates total and dynamic power of unseen designs with 3.60 % and 8.81 % error against on-board measurement, where Vivado's own estimate averages 21.82 % **[T, arXiv:2201.10114 abstract and §V]**. PRIMAL [@zhou2019primal] (ASIC reference) learns cycle-level power from RTL register traces. These two works are the exception in this section: their ground truth is board measurement, and they show the vendor estimator itself is ~20 % off. Their scale is small (tens of PolyBench-type kernels on one board **[T, same sources]**), so whether the error holds across devices is open.

## 7. Timing prediction after synthesis and placement

At the RTL/netlist level, the ASIC literature leads: Barboza et al. [@barboza2019timing] predict post-route slack before routing with reduced pessimism; Guo et al. [@guo2022timing] use a timing-engine-shaped GNN for pre-routing slack. On FPGAs, the pre-route delay model inside VPR/Tatum [@murray2018tatum; @murray2020vtr8] uses a lookahead delay map rather than learning. LAMDA [@ustun2019lamda] and InTime [@kapre2015intime] predict final timing from early stages in order to tune tool parameters for closure; they show that post-placement timing correlates well with post-route timing but synthesis-stage timing much less so **[unverified]**. Zheng et al. [@zheng2014highlevel] show that HLS can recover period by recognising multicycle paths at behavioural level — the inverse problem: making the timing model *coarser and correct* rather than finer.

## 8. Congestion and routability prediction

From HLS: Zhao et al. [@zhao2019congestion] trace post-route congestion back to IR operations and predict vertical and horizontal congestion with **6.71 % and 10.05 % error** (abstract) using GBRT; the body reports MAE of 9.59 % / 14.54 % / 9.70 % (vertical / horizontal / average) after filtering, on a different evaluation set **[T, arXiv:1905.03852 Table IV]** — the two pairs of numbers are not explained as the same metric in the text we read, enabling source-level hotspot feedback. From placement: Maarouf et al. [@maarouf2018congestion] and Martin et al. [@martin2021effective] predict FPGA routing utilisation during placement with classical ML; Yu and Zhang [@yu2019painting] and Alawieh et al. [@alawieh2020gan] treat placement as an image and forecast congestion maps with conditional GANs; Yu and Zhang report per-pixel accuracy of 43.3–74.9 % on unseen designs (VTR-type designs of 419–9,503 LUTs, Vivado) **[T, arXiv:1904.07077 Table 2]** — far from the ~10 % errors of scalar predictors, because a map is a much harder target; Alawieh et al.'s numbers are **[unverified]**; Goswami and Bhatia [@goswami2021congestion] use regression. Pistorius and Hutton [@pistorius2003placement] measure Rent exponents of placed FPGA designs to evaluate architectures. The MLCAD 2023 FPGA macro-placement contest made routability prediction the scoring loop of a placer **[unverified]**.

## 9. A-priori wirelength: Rent's rule

The theory predates ML by decades. Rent's rule (T = t·g^p) [@landman1971rent] relates terminal count to gate count of partitions; Donath [@donath1979wire] derived the average interconnect length of a hierarchical placement from it; Davis, De and Meindl [@davis1998stochastic] gave a complete stochastic wire-length distribution; Stroobandt [@stroobandt2001apriori] surveys the a-priori estimates. For FPGAs, Fang (a Master's thesis supervised by Rose) [@fang2008rent] models routing demand early from logic-block and routing-architecture parameters, Lam et al. [@lam2008analytical] relate logic architecture to density analytically, and Kannan et al. [@kannan2004metrics] propose metrics for comparing interconnect estimators. These models give *distributions*, not per-net values, and their parameter p must itself be measured from a partitioned netlist; they remain the only estimators with a principled lower-bound flavour (a design with Rent exponent p needs routing capacity that grows as a function of p), which ML models lack.

## 10. Comparison table

| Work | Year | Target metric | From → to | Method | Dataset / devices | Error reported | Artifacts |
|---|---|---|---|---|---|---|---|
| Dai et al. [@dai2018fast] | 2018 | LUT, FF, DSP, BRAM, clock | HLS report → post-impl. | Lasso/ANN/XGBoost, 87 features | 1,300 samples, 65 designs; Z-7020, A7-100T, K7-160T, V7-585T | HLS: 141.2 % LUT RAE (Z-7020); XGB: 3.7 % **[T, Tab. III]** | dataset released **[A]** |
| Pyramid [@makrani2019pyramid] | 2019 | throughput, area, Fmax | HLS report → post-impl. | stacked ensemble | 90 benchmarks; A7/K7/V7, Vivado 2017.2 | 3.5–6.3 %; HLS 88.4–112.5 % res., 17.2–28.1 % timing **[T, Tab. I]** | none found |
| Zhao et al. [@zhao2019congestion] | 2019 | routing congestion | HLS IR → post-route | GBRT, LR, ANN | Vivado HLS kernels | 6.71 % V / 10.05 % H (abstract); MAE 9.59/14.54 % **[T, Tab. IV]** | none found |
| Ustun et al. [@ustun2020delay] | 2020 | operator delay | HLS IR → post-route | GNN (D-SAGE) | DSP-heavy datapaths | −72 % RMSE vs Vivado HLS **[A]** | code [unverified] |
| IronMan [@wu2021ironman] | 2021 | resources, timing | IR → post-impl. | GNN + RL DSE | synthetic DFGs [unverified] | LUT MAPE 7.4–9.2 % vs HLS 92.2–122.4 % **[T]** | code |
| Wu et al. [@wu2022gnnhls] | 2022 | resources, timing | IR → post-impl. | GNN benchmarking | synthetic + real DFG/CDFG | PNA-R LUT 4.02 % (DFG), 10.27 % (CDFG) **[T]** | dataset + code |
| GNN-DSE [@sohrabizadeh2022gnndse] | 2022 | latency, util. | pragma'd C → post-HLS | GNN surrogate | Merlin, MachSuite/PolyBench | [unverified] | code |
| HARP [@sohrabizadeh2023harp] | 2023 | latency, util. | pragma'd C → post-HLS | hierarchical GNN | HLSyn | [unverified] | code |
| Gao et al. [@gao2024hierarchical] | 2024 | post-route QoR | source → post-route | hierarchical GNN | [unverified] | 6.9–10 % per metric; ADRS 6.91 % **[T, Tab. III]** | [unverified] |
| HL-Pow [@lin2020hlpow] | 2020 | power | HLS → on-board power | CNN, GBDT… | PolyBench kernels | 4.67 % MAE (24.03 mW) **[T]** | none found |
| PowerGear [@lin2022powergear] | 2022 | power | HLS graph + activity → on-board power | edge-centric GNN | PolyBench kernels | 3.60 % total, 8.81 % dynamic; Vivado 21.82 % **[T]** | code **[T, p. 1]** |
| Maarouf et al. [@maarouf2018congestion] | 2018 | routing util. | placement → route | ML regression | UltraScale (ISPD 2016 set) [unverified] | [unverified] | none found |
| Alawieh et al. [@alawieh2020gan] | 2020 | congestion map | placement → route | cGAN | large Xilinx FPGAs | [unverified] | none found |
| Yu & Zhang [@yu2019painting] | 2019 | congestion map | placement → route | cGAN | 8 designs, 200 placements each, Vivado | per-pixel acc. 43.3–74.9 % (unseen design) **[T, Tab. 2]** | none found |
| Fang [@fang2008rent] | 2008 | routing demand | architecture parameters → channel width | empirical analytic model | VPR/MCNC benchmarks | MAPE 6.2 % training, 5.8 % validation (fully flexible routing) **[T, p. 50, Tables 4.2–4.3]** | — |
| LAMDA [@ustun2019lamda] | 2019 | timing | early stages → post-route | ML | Vivado | [unverified] | — |
| DB4HLS [@ferretti2021db4hls] | 2021 | dataset | — | exhaustive DSE | >100,000 points, 39 MachSuite functions **[T, p. 1]**; Vivado HLS 2018.2, xczu9eg @10 ns **[A]** | — | MySQL DB |
| HLSyn [@bai2023hlsyn] | 2023 | dataset | — | pragma DSE | 42 kernels, >42,000 designs **[A]** | — | GitHub |
| ForgeHLS [@peng2025forgehls] | 2025 | dataset | — | BO-driven pragma insertion | >400k designs, 846 kernels, >200k CPU-h **[A]** | — | GitHub |

## 11. Benchmarks and datasets

Kernel suites — CHStone [@hara2008chstone], MachSuite [@reagen2014machsuite], PolyBench, S2CBench — are the raw material. Datasets with labels: Dai et al.'s release (post-implementation, four devices) is small but has the right ground truth. DB4HLS [@ferretti2021db4hls] is large (>100,000 points from exhaustive explorations of 39 MachSuite designs) but its labels are Vivado HLS 2018.2 synthesis outcomes at a single device and clock **[A]**. HLSyn [@bai2023hlsyn] (42 kernels, >42,000 designs) labels Merlin-compiler designs generated with AutoDSE's heuristics, run through the SDx (v1) and Vitis (v2) HLS flows, i.e. post-HLS reports **[T, NeurIPS paper §3]**. ForgeHLS [@peng2025forgehls] scales to >400k designs over 846 kernels **[A]** and extracts latency and resources from Vitis HLS's `csynth.xml` **[T, arXiv:2507.03255 App. H]**. For RTL-level and placement-level work, CircuitNet [@chai2023circuitnet] (ASIC), Koios [@arora2021koios] and the VTR benchmarks [@murray2020vtr8] provide designs but few labelled post-route timing/congestion datasets for FPGAs. **The largest datasets carry the least trustworthy labels**: none of DB4HLS, HLSyn or ForgeHLS (confirmed in the full texts of HLSyn and ForgeHLS) labels every point with post-route timing and utilisation, so models trained on them learn to reproduce the HLS tool's estimate, including the 100 % LUT error.

## 12. Uncertainty and confidence

Almost every work reports a point estimate and a mean error. Ensembles (Pyramid) give variance implicitly but do not report it. Bayesian-optimisation DSE uses a Gaussian-process posterior for acquisition: Prospector [@mehrabi2020prospector] does so for HLS accelerators, HGBO-DSE [@kuang2023hgbo] with a GNN front end, ForgeHLS's data generator with scikit-optimize **[T, arXiv:2507.03255 App. H]** — but none reports the calibration of that posterior (coverage of its intervals) against post-route results. Conformal prediction [@angelopoulos2023conformal] offers distribution-free intervals with guaranteed coverage under exchangeability and would be directly applicable; a dedicated search (method file, queries U1–U4) found no FPGA/HLS QoR paper using it, nor one reporting interval coverage. Out-of-distribution behaviour — a kernel unlike the training set, a new device, a new tool version — is where the models fail, and the transfer-learning works [@kwon2020transfer; @bai2022crossplatform] are the only ones that measure it.

## 13. What is known

1. HLS tools' resource reports are wrong by ~100 % RAE for LUT and FF and ~10–20 % for DSP and BRAM on 7-series parts [@dai2018fast] **[T]**; their timing estimates are wrong by 17–28 % [@makrani2019pyramid] **[T]**.
2. Non-linear learned corrections from report features cut LUT/FF RAE to a few percent in-distribution [@dai2018fast] **[T]**.
3. GNNs on the program graph can predict without running HLS, at 4–11 % MAPE in-distribution [@wu2022gnnhls; @gao2024hierarchical] **[T]**.
4. Congestion is predictable from IR with ~7–15 % error [@zhao2019congestion] **[T]** and from placement images with GANs.
5. Rent's-rule models give principled a-priori wirelength distributions but not per-design accurate values.
6. Errors are self-reported on the authors' own splits; we found no independent reproduction of any headline number above.

## 14. Open problems (justified)

1. **Post-route labels at scale.** The big datasets label with HLS output; the post-route datasets are ~10³ samples. Justification: §2 shows the label itself is off by ~100 % for LUTs, so a surrogate's ADRS on HLS labels says nothing about post-route optimality.
2. **Rank fidelity and decision-quality metrics.** MAPE/RAE are reported; Kendall τ or the regret of the DSE decision against post-route Pareto fronts are rarely. Justification: DSE needs order, not values.
3. **Calibrated uncertainty.** No conformal or calibrated intervals in FPGA QoR prediction (§12). Justification: an optimiser that knows its predictor is unsure can spend a real flow run there (active learning), which is the obvious way to close the gap cheaply.
4. **Transfer across tool versions and devices.** Models are trained on one Vivado version and one part; vendor releases change the mapping. Justification: [@dai2018fast] needed per-device models; [@bai2022crossplatform] addresses kernels, not devices.
5. **Prediction as a cost term, measured end-to-end.** Only [@ustun2020delay] measures what a better predictor buys after scheduling; the right figure of merit is the QoR of the final design, not the prediction error.
6. **Open ground truth.** Nearly all labels come from closed vendor tools whose estimators are themselves undocumented, so results cannot be re-derived. An open flow with a bit-exact path from source to routed design (Yosys + nextpnr/VPR) allows labels to be regenerated, audited and versioned — none of the datasets above uses one.
7. **Lower bounds.** No predictor gives a bound (e.g. "this kernel cannot fit below N LUTs on this fabric"). Rent-type theory is the only route to one; combining it with learned models is unexplored.
8. **Power ground truth.** Predictors are validated against vendor power models, not board measurements (§6).

## 15. Where an open educational toolchain fits

A flow such as Silinx's (Yosys synthesis, its own pack/place/route and bitgen checked byte-identical against ISE on Spartan-3E) can label every point with real post-route utilisation and timing, deterministically and without licences, which is exactly what problems 1, 4 and 6 lack. Its scale (small devices, teaching designs) limits it to methodology rather than to state-of-the-art accelerator benchmarks, but it can measure the *estimate-vs-post-route gap of its own early reports* — the quantity [@dai2018fast] measured for Vivado HLS — and publish it with the dataset.
