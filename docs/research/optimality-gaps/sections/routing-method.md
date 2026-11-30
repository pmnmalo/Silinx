# Method: FPGA routing front

Date: 2026-11-28. Reviewer: one agent session; time-boxed, so the search is targeted, not fully exhaustive.

## Queries
- Web search: "RWRoute open source timing-driven router UltraScale+ TRETS speedup Vivado"; "FPGA'24 runtime-first routing contest results winners speedup over RWRoute"; "Gort Anderson SAT PathFinder hybrid FPGA routing unroutable proof"; "VTR 8 router run-time wirelength critical path delay VTR 7"; "Rubin DeHon timing-driven pathfinder pathology"; "nextpnr router2 algorithm"; "Corolla GPU-accelerated FPGA routing".
- Semantic Scholar batch (28 DOIs/arXiv ids) for metadata; title search for 20 further topics (rate-limited: only 1 returned results).
- Crossref for volume/issue/pages of 10 entries.
- Snowballing: from PathFinder, SDR, RWRoute, contest pages and DiffRouter's related work.

## Sources fetched (full text, read with pdftotext, in `fetched-routing/`)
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

## Metadata checks
All 42 entries with a DOI checked against Crossref (search and works API) or Semantic Scholar batch; three wrong recalled DOIs corrected (Rubin–DeHon, Fung et al., Lee–Wong is ISPD 2002 not TCAD 2003); Gort–Anderson "combined" is TVLSI 2013. dblp blocked the client (bot check).

## Criteria
Inclusion: FPGA routing algorithms, exact formulations, convergence/quality studies, routability prediction, contests; ASIC only as reference (ISPD 2018). Exclusion: pure architecture studies, ASIC global routing beyond the reference.

## Counts
- Records identified: ~80; screened: 52; included: 42 bib entries.
- Numbers from full text with section/table: 6 papers; from fetched abstracts: 7; from secondary snippets (flagged): VTR 8, RWRoute, Zhou 2020.

- Added after review: Fraisse et al., FPGA 2016 (DOI 10.1145/2847263.2847342, Crossref); the ACM page refused (403) and no open copy or abstract was found, so it is cited without numbers [unverified]. PathFinder's figures (2.1/4.7 %, 4.6/12.6 %, 3.5 %) re-read in a fresh fetch of the course copy: Sec. 4.1–4.2, Tables 1–3, printed p. 116.
