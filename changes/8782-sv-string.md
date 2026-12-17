In short:

- SystemVerilog test benches can use `string`: text compared, joined, indexed, printed, and its methods (`len`,
  `substr`, `toupper`, `atoi`, `itoa`…).

In detail:

- **SystemVerilog's string (#8782, phase 1 of #8664):** `string` variables, arrays of them, arguments and results;
  `==` / `<` as text, concatenation and replication, `s[i]`, an integral value assigned as its characters; every method
  of IEEE 1800 6.16. Simulated, read by Check Syntax and the MCP's `simulate`; synthesis refuses it ("it belongs to a
  test bench"). A Verilog-2001 net named `string` stays a net.
