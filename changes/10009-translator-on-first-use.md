In detail:

- **The VHDL to Verilog translator loaded on first use (#10009):** a circuit's Verilog holds the library's chips, translated
  from their VHDL, so the page loaded the translator at every start. It now loads the first time a project with a circuit
  needs it, as the primitives' libraries do (#7107): `core/translate-lazy.js`, awaited by every path that makes a circuit's
  HDL (the interface, the MCP server, the grader, the browser edition). The HDL made is the same. The start-up goes from
  3,591 to 3,555 KiB, which leaves room for the types of the VHDL expressions (#9759).
