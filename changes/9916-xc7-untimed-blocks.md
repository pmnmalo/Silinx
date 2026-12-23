In short:

- On the 7-series the timing says when paths of shift registers, LUT RAMs, large block RAMs, multipliers with registers or the
  pins' DDR registers were not timed, instead of "All constraints met".

In detail:

- **The blocks nextpnr does not time in full on the 7-series (#9916, #9958):** its timing leaves out paths of shift registers and
  RAMs made of LUTs, of the 36 Kbit block RAMs (RAMB36E1), of the DSP48E1s with registers of their own, and of the pins' DDR
  registers and SERDES. The console, the Static Timing Report, the Design Summary and the MCP server's Place & Route report now
  say how many of each the design has, and that the constraints were met on the paths timed. A design with nothing but a shift
  register no longer says that no clock is constrained.
