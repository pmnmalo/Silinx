In detail:

- **traffic-circuit's figures in its test (#11583):** Check Syntax of `crossing` says 23 signals and 18 processes since #10821: its output
  `phase`, read by the instance `lamps`, goes through a signal of its own, which VHDL-93 asks for. The test expects them, and checks the VHDL.
