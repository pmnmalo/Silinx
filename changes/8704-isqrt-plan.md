In short:

- **isqrt-fpga's verification plan:** the example has a plan (its display's test bench, the C function's random one);
  Run Regression shows both done.

In detail:

- **isqrt-fpga's verification.json (#8704):** a directed item (`tb_isqrt`, `isqrt_top`) and a random one
  (`tb_isqrt_random`, `isqrt`, its three cover points), as the MCP and the Verification Plan dialog write it; its
  regression in test/isqrt-example.test.js and test/mcp-regression.test.js.
