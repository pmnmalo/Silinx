In short:

- The program page of a Gowin board is titled by its part (Program the Gowin GW2AR-18C — SRAM), no longer "Gowin GW1N" for
  every one.

In detail:

- **The Gowin program page's title (#7188):** Configure Target Device titled every Gowin board by its family's name,
  `Gowin GW1N`, the Tang Nano 20K's GW2AR-18C and the Tang Primer 25K's GW5A-25A too; it now names the board's part
  (`Program the Gowin GW1NR-9C — SRAM`, `… GW2AR-18C …`, `… GW5A-25A …`; the other families' pages as before), in
  Portuguese too (web/js/program-open.js, by the family profile's programTitle, core/family-profile.js). Tests: family-profile;
  the UI tests standalone-program (the Tang Nano 9K's, 20K's and Tang
  Primer 25K's titles) and program-open.
