In detail:

- **An `included file's messages name it (#8884):** a syntax error, a preprocessor error or a location inside a Verilog
  `` `include ``d file was reported against the file that includes it, at the included file's line numbers; it now names
  the included file (its project path) at its own line, as do the modules and packages it defines.
