In short:

- **Mutation checks:** an AI assistant can judge a test bench by the bugs it catches. Silinx changes a module a little at
  a time (an operator, a constant, a condition, a state's transition) and reports each change the bench misses, its
  score, and a bench that catches nothing.

In detail:

- **Mutation checks, core and MCP (#8707):** core/mutation.js makes a module's mutants from the VHDL and Verilog lexers'
  tokens (operators swapped, `not` dropped, constants changed, conditions inverted, a state's transition dropped), runs a
  test bench on each with the regression's bench runner (killed, survived, did not compile), and reports the survivors,
  the score and a weak bench. The MCP's `mutation` tool is in the `verify` set.
