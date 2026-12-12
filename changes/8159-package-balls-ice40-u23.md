In short:
- A bare iCE40 chip's QN84 is drawn with its two rows of pads (A1–A48, B1–B36), its CB132 and UWG30 with their own balls, and a Cyclone V SE's U23 28 by 28: every I/O pin of each is drawn.

In detail:
- The iCE40's CB132, UWG30 (6 rows of 5) and QN84 (a QFN of two rows of pads) and the Cyclone V SE's U23 drawn as Lattice's and Intel's pinout files give them (`scripts/gen-package-balls-pinouts.mjs`, each file checked by its SHA-256); before, they were drawn by their count, without some of their I/O pins (#8159).
- A chip's ball grid may have other rows than columns (`rows`), and the packages its count draws right (a full grid, its corners empty) are no longer written in the generated ball modules, the 7-series' too (#8159).
