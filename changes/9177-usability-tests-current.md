In detail:

- **The Usability tests follow the interface again (#9177, #9179, #9180):** the scheduled run of 2026-12-20 failed in
  all four jobs. SSim's Instances and Objects are read in the side panel's Simulation tab, where they are since #8545;
  I/O Pin Planning's board is its SVG drawing (the DOM board went in #8540), its parts' tips in their `<title>`; Import
  Project… has no Software: row since #8837; the tablet's Engine ▸ Compiled waits for the bench's ready line, which a
  slow runner writes seconds after the engine's time is reset; the HDL simulation's run ends with its coverage summary
  (#9181) and, run again, keeps its waves (#9136); Check Constraints also warns of dp given LED0's pin, a part of another
  kind (#8356).
