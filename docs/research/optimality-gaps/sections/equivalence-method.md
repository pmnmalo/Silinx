# Method: equivalence and correctness of optimisations

## Scope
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

## Sources and queries (2026-11-28)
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

## Inclusion criteria
A work is included if it is peer reviewed, or is the documentation of a tool in use, and if it contributes
one of: a method, a complexity result, a tool, or an empirical study of bugs about the correctness of
synthesis or implementation transformations.

## Corrections from the first draft
- **Wrong DOIs fixed** (Crossref resolved them to other papers): van Eijk, Jiang & Hung, Mishchenko 2008,
  Baumgartner 2006, AQUILA, Touati, Koelbl, Ritirc, Du 2021, Mony, Pixley, Even, Singhal.
- **Placeholders dropped:** simfuzz, bit2netlist, ziener, chockler.
- **Keys renamed** to firstauthorYEARword: `sheeran2000checking`, `even1996retiming`, `singhal2001theory`,
  `ritirc2017column`, `herklotz2024hyperblock`, `herklotz2021formal`, `herklotz2020finding`,
  `kaufmann2020incremental`, `yang2011finding`, `aagaard1993verifying`.
- **Fake BAUM/min-area retiming entry removed** (`baumgartner2001min`).

## Added (34 new references)
The ones that matter most: `jiang2006retiming`, `jiang2007inductive`, `liveris2009complete`,
`kahne2005retiming`, `kuehlmann2001transformation`, `mishchenko2008recording`, `case2007automated`,
`possani2020parallel`, `goldberg2001using`, `zhang2003validating`, `karfa2008equivalence`,
`pardalos2022resource`, `pardalos2024who`, `cosgrove2026finding`, `loow2021lutsig`,
`marakkalage2024scalable`, `sohanghpurwala2025pvbit`, `kaufmann2020incremental`. The bibliography now has 64
entries, all cited.

## Read in full (local PDFs)
- kundu2010translation (TCAD 2010), loow2021lutsig (CPP 2021).

## What remains unverified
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
