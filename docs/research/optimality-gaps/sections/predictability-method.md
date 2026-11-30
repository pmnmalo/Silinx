# Method: predictability and early QoR estimation section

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
