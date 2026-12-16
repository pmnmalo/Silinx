In detail:

- **The start-up's headroom (#8698):** the Test Bench Wizard (web/js/tbwizard.js) loads on first use, not at start-up:
  the truth table's helper `designSources` moved to a module of its own (web/js/design-sources.js, still exported by
  tbwizard.js), with no change of behaviour; 3,650 → 3,635 KiB of eager code, the budget kept as it was.
