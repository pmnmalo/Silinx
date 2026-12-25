In detail:

- **Limits of the files included (#10643):** a Verilog source includes at most `MAX_INCLUDES` files (32 768) and `MAX_INCLUDE_TEXT`
  characters in all, and an `` `include `` nested too deeply ends the reading (src/verilog/lexer.js): one error, where a file including
  itself twice took a time that doubled at each level.
