In detail:

- **Two tests the nightly found red (#10992, #10993):** the lone FPGA's top test looks for its bitstream by a name with `/` on
  Windows too, and says which bitstreams there are and what the run said when it is not there; the test of the editors
  with no device asks for the ASM chart's Generics table, no longer for the paragraph #10766 moved to the guide.
