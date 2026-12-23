In short:

- **Zynq boards: a function's software and hardware compared:** right-click a function of a Zynq's program and choose
  **Compare Function in the PS and the PL** to see both versions' figures side by side, for the same calls.

In detail:

- **Compare Function in the PS and the PL (#9246, step 4):** in the text editor's right-click menu, and the MCP's
  `compare_function`. The calls the program makes on the simulated PS run again on the function's hardware. The console says the
  steps a call takes in the PS (of Silinx's C interpreter, not Cortex-A9 cycles), the clock cycles it takes in the PL, the
  hardware's latency and size as Silinx HLS reports them, and any call with another result. No speed-up is given, as the two
  counts are not of one unit.
