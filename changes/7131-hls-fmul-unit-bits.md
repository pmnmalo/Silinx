In detail:

- **The MCP's fmul allocation test (#7131):** `test/mcp-hls.test.js` expected the shared fmul unit's register bits from
  before #6996's late placement (2876); the report now says 2204, the unit's 17 cycles and 19 states and the module's 61
  cycles unchanged. The expectation updated with its reason.
