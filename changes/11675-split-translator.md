In detail:

- **The VHDL to Verilog translator split (part of #11675):** core/translate-to-verilog.js was at 999 lines. The types and the expressions are a module of their own, core/translate-ver-exprs.js, moved as they were: the repository's 254 VHDL files are translated the same. Test: translate-ver-modules.
