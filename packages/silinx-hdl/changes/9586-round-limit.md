In detail:

- **A limit of the rounds in a delta (#9586):** Simulator's maxRounds (100 times maxDeltas by default, 1,000,000): the
  rounds of processes woken since the last delta, past which a zero-delay loop of Verilog's blocking or continuous
  assignments stops with the delta cycle limit's error, instead of running for ever.
