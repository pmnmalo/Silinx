# Method: logic synthesis and technology mapping

## Search
- **Web search queries:**
  - `LEKO LEKU optimality study FPGA logic synthesis Cong Minkovich gap`
  - `Ling Singh Brown "FPGA technology mapping: a study of optimality" DAC 2005`
  - `Haaswijk Soeken exact synthesis DAG topology families`
  - `Reichl Slivovsky SAT-based exact synthesis of subcircuits`
- **Author publication list (snowballing):** people.eecs.berkeley.edu/~alanmi/publications/ (ABC: rewriting, mapping, priority cuts, WireMap, resubstitution, don't-cares, exact synthesis).
- **Benchmark records:** github.com/lsils/benchmarks (the README and best_results/README.md, "Best LUT-6 Implementations - 2026").
- **Semantic Scholar Graph API:** `paper/search/match?query=<title>` and `paper/DOI:<doi>` for every bib entry's title, year, venue, DOI and authors. Several DOIs in the first draft were wrong and have been corrected.
- **Venues covered:** DAC, ICCAD, DATE, ASP-DAC, IWLS, FPGA, TCAD, TRETS, AAAI, SAT, arXiv.

## Inclusion criteria
- **Included:** multilevel AIG optimisation, don't-cares and resubstitution, exact synthesis, K-LUT mapping, optimality and gap studies, and recipe selection. FPGA first; ASIC work only as the reference for a technique (exact delay, DRiLLS).
- **Excluded:** approximate synthesis; standard-cell mapping on its own; ML internals (another section covers them).

## Full texts read (pdftotext, grepped for every number; in sota/fetched-logic/)
cong2007 (eScholarship), dac06_rwr, tcad06_map, iccad05_map, iccad07_map, trets09_wmap, date12_lut, aspdac18_satlut, tcad24_acd, tcad25_resub, date05_satdc, fpga09_mfs, tech05_fraigs, iwls20_sim/arXiv 2007.02579, date20_rwr, riener22, tcad20_exact (two copies), iccad17_eds, fiser09, drills, boils, flowtune, openabc, arXiv 2310.07846 (DAG orchestration), arXiv 1804.05714 (Yu et al.), eSLIM (LIPIcs), AAAI'23 QBF, EPFL README and best_results.

Fourth pass (local PDFs, read in full): ling2005optimality (DAC 2005: its 67% is a building block, Table 2; the benchmark circuits gain 4% in total, at most >9%, Table 1: corrected), cong1992flowmap (ICCAD 1992), chen2004daomap, mishchenko2006improvements (the FPGA'06 version; the TCAD'07 pages stay), haaswijk2018sat.

Third pass (local PDF): cong2007optimality read in full again; its page locators corrected (Table III p. 7, LEKU p. 2 and p. 9). neto2019lsoracle read in full (local PDF).

**Total: 28 full texts and 2 benchmark pages.**

## Counts
- **References in logic.bib:** 48, all cited in logic.md.
  - Metadata checked through the Semantic Scholar API or the paper's own first page: 46.
  - Software and repository citations (Yosys, the EPFL best-results page): 2.
- **Numbers verified against a page of the full text:** every figure in logic.md except the following.
  - **Abstract only:** none since the fourth pass (Ling 2005 and Haaswijk DAC'18 read in full). The 63.43% is confirmed in the TCAD'20 full text (p.11).
  - **As cited in another paper:** area mapping is NP-hard (Farrahi), both via Calvino 2025 p.1 and Mishchenko 2006 p.7; DAOmap's 29% fewer LUTs, via Cong 2007 p.7.
- **Cited for the technique only, no number taken (full text not read):** cong1995cutmap, cong1999cutenum, chen2004daomap, manohararajah2006heuristics, safarpour2006efficient, lin2022novelrewrite, possani2018unlocking, riener2019onthefly, haaswijk2018deep, zhu2020exploring, kabanets2000circuit, brayton1984logic, brayton2010abc, farrahi1994complexity.

## Unreadable
- Farrahi (IEEE, paywalled).
- Kojevnikov et al., SAT 2009: the author PDF did not download. The paper was dropped from the bib.

- Added after review: ROVER (Coward, Drane, Constantinides, TCAD 2024; Crossref): arXiv:2406.12421 fetched, its abstract used. Cong and Minkovich's locators converted to printed pages (TCAD 26(2), pp. 230-240).
