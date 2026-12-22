In detail:

- **The iCE40, the ECP5 and the Gowin at `synthGoal: 'speed'` (#9536):** Place & Route runs nextpnr with several seeds
  (`src/nextpnr-seeds.js`: ten, four over 2000 cells, two over 8000) and keeps the best, by the slowest clock's frequency or,
  with several clocks all constrained, by the least part of its constraint a clock reaches; `report.par.seed` and
  `report.par.seeds` as the 7-series' best of 3 seeds. A design with no clock is run once.
