In detail:

- **PSL liveness properties (#8774):** the VHDL parser reads `assert always ([a ->] [next] eventually! b) [abort r] @
  clock;`, VHDL-2008's directive or its `-- psl assert …` comment. It lowers it to its monitor, signals `silinx$live<N>`
  and `silinx$pending<N>` as the Verilog front end's `s_eventually`. Another PSL property gets a warning and is not
  checked. The lexer reads `!`.
