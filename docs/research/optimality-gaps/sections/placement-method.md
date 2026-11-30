# Method: packing and placement front

Date: 2026-11-28. Two passes. 50 references.

## Queries
- Web search: "DREAMPlaceFPGA arXiv analytical placement FPGA GPU"; "Chang Cong Xie Optimality and scalability study of existing placement algorithms PEKO".
- Crossref bibliographic queries (metadata checking) for 30 titles: VPR, T-VPlace, T-VPack, PEKO (ASP-DAC 2003, TCAD 2004), timing PEKO (ICCAD 2003), HeAP, Titan, VTR 7/8, AAPack, RippleFPGA, UTPlaceF/2.0, GPlace, elfPlace, DREAMPlaceFPGA, ISPD 2016/2017 contests, Circuit Training, its assessment, RLPlace, FPGA congestion ML.
- Semantic Scholar API (abstracts) by DOI for elfPlace, VTR 8, RLPlace, Cheng et al. 2023.

## Sources read (full text or abstract)
- Full text: Chang, Cong, Xie, ASP-DAC 2003 (author PDF, pdftotext): abstract and Tables 3–6 headings.
- Presentation slides: DREAMPlaceFPGA, ASP-DAC 2022 (aspdac.com PDF).
- Abstracts: elfPlace, VTR 8, RLPlace, OpenPARF (arXiv), DREAMPlaceFPGA-MP (via search summary), Cheng et al. 2023.
- Downloads kept in sota/fetched-placement/ and scratchpad (pdftotext only).

## Third pass (local PDFs, read in full)
- chang2004optimality (TCAD 2004), cong2003timing (ICCAD 2003, T-PEKO), li2019elfplace (ICCAD 2019), rajarathnam2022dreamplacefpga (ASP-DAC 2022; the slides' figures replaced by the paper's Table II), liang2021amfplacer (ICCAD 2021), elgammal2022rlplace (TCAD 2022).

## Fourth pass (local PDFs, read in full)
- betz1997vpr (FPL 1997), marquardt2000timing (FPGA 2000; its 42% is a post-route speed increase: corrected), chang2003optimality (ASP-DAC 2003), murray2013titan (FPL 2013), yang2016ispd, yang2017ispd, pui2016ripplefpga, li2017utplacef, li2018utplacef2, pattison2016gplace, mirhoseini2021graph (Nature 2021), cheng2023assessment (ISPD 2023), murray2020vtr (TRETS 2020; the duplicate key murray2020vtr8 unified on it). The Titan TRETS 2015 numbers stay [unverified].

## Second pass
- nextpnr source read via GitHub API/raw: common/place/{placer1,placer_heap,placer_static}.cc headers and code, common/kernel/command.cc options, each architecture's arch.cc (defaultPlacer/availablePlacers).
- Full text (pdftotext): OpenPARF (arXiv 2306.16665), DREAMPlaceFPGA-MP (arXiv 2311.08582), AMF-Placer (ICCAD 2021, author PDF), AMF-Placer 2.0 (arXiv 2210.08682; read in full again from the local PDF, second pass), Pan-Halpin-Ren timing-driven placement chapter (UT Austin PDF).
- Crossref metadata for 30 more titles (SimPL, ePlace, RePlAce, DREAMPlace, NTUplace3, Kraftwerk2, RPack, MLCAD 2023, ISPD 2006, Learn to Place, logic duplication, placement-driven mapping, retiming placement, Brenner legalisation, Caldwell end-case placers, SAT routing).

## Not readable / not read
- HeAP and Titan TRETS full texts; Vivado UG904 (the PDF supplied in the second pass was another document); nextpnr docs (docs/heap.md returned 404; placer list unverified). cadlab.cs.ucla.edu and every eecg.utoronto.ca / janders host refused connection (HeAP, Titan FPL/TRETS, VPR, T-VPlace, T-VPack, VTR 8, RLPlace author PDFs); scispace/typeset copies of T-PEKO and HeAP returned HTML only; core.ac.uk 403. HeAP and Titan TRETS numbers are therefore from search-engine abstracts and tagged [unverified]. UTPlaceF, RippleFPGA, GPlace and the ISPD 2016/17 contest papers were not obtained in the first pass (ACM/IEEE paywall; RippleFPGA CUHK archive copy failed); they were read in full in the fourth pass (above), and their numbers now cite pages.

## Inclusion criteria
FPGA packing/placement works with quantitative QoR against a stated baseline; ASIC works only as the reference for a technique or for optimality measurement (PEKO); peer-reviewed or arXiv; open-source tool documentation for nextpnr.

## Counts
Bib entries: 50 (46 with DOI checked via Crossref or the fetched source; 4 flagged in `note`). Full text read: 7 papers + nextpnr source; abstracts: 6. Numbers in placement.md not traced to a read source are tagged [unverified].

- Added after review: Hagen, Huang and Kahng (DAC 1995), Cong, Romesis and Xie (ISPD 2003), Kahng and Reda (ISPD 2005), Kahng and Mantik (ISQED 2002): metadata from Crossref; the ACM pages refused (403), IEEE Xplore returned no abstract, and no open copy was found, so they are cited by title only [unverified]. PEKO's later 20 % and mPL's 24 % read in cong2007optimality, p. 231; T-PEKO's PAR figures (8.3 %, 4.1 %, PAR sometimes better than the constructed upper bounds) in cong2003timing, p. 477; PEKU's ratios in chang2004optimality, p. 537. cong2003timing's locators converted to printed pages (pp. 472-478).
