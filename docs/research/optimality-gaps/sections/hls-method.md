# Method: HLS front (scheduling, modulo scheduling, allocation, binding, HLS–physical co-optimisation)

Date: 2026-11-28. One reviewer (agent), one session; no paywalled access, no sign-ins.

## Research question
What is known, with numbers, about the gap between heuristic and optimal (or best-known) solutions in HLS
scheduling/pipelining/binding, between the scheduler's model and the implemented circuit, and between HLS and
hand RTL, on FPGAs (ASIC work only where it is the technique's reference)?

## Queries (web search, Crossref `query.bibliographic`, arXiv API)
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

## Inclusion / exclusion
- Include: algorithms for HLS scheduling, modulo scheduling, allocation/binding or their joint/physical
  co-optimisation, with an FPGA evaluation, or the ASIC/VLIW origin of a technique used in FPGA HLS; studies that
  measure heuristic vs optimal, model vs implementation, or HLS vs hand RTL; tools whose scheduler is the baseline of
  such studies; surveys used for snowballing.
- Exclude: pure DSE/pragma-tuning papers without a scheduling component (except ScaleHLS/HeteroCL as context);
  software-pipelining papers for CPUs not used by HLS; GPU/CGRA mapping; papers whose metadata could not be checked.
- Numbers are reported only from full texts read here (page/table given); abstract-only claims are marked
  [abstract], others [unverified].

## Counts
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

## Threats to validity
Single reviewer; English only; search-engine coverage; the gap numbers rest on a few groups' benchmark suites
(CHStone, MachSuite) and academic flows (LegUp, Nymble, XLS); no commercial-tool gap measurement exists to compare.

- Added after review: Zhang and Liu, ICCAD 2013 (Crossref, DOI 10.1109/ICCAD.2013.6691121); IEEE Xplore gave no abstract and no open copy was found [unverified]. Locators of dai2018sds, lahti2019there and dai2018fast converted to printed pages; Modulo SDC's −32 % re-read: circuit wall-clock time, cycles × period (canis2014modulosdc p. 6).
