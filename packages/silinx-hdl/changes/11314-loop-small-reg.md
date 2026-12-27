In detail:

- **A loop on a `reg` of a few bits (#11314):** its start, condition and step are written for the synthesis with their operators, never as tables of their values (functions), which Yosys refuses there.
