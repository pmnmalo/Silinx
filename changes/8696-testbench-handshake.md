In short:

- **Test benches for HLS hardware:** the Test Bench Wizard's *Handshake* (on its Clock and Reset page, ticked for a
  module with `ap_start` and `ap_done`) makes each vector a transaction: the inputs set and the start raised, the done
  waited for, the outputs read then; the C function itself can be the reference model. In Portuguese too.

In detail:

- **The Test Bench Wizard's handshake (#8696):** `core/testbench-handshake.js`, the bench's driver (the inputs, the start)
  and monitor (the done waited for at most a timeout, the outputs read then, an output when its `_ap_vld` says it is
  valid), in VHDL and in Verilog; the done, the valid ports, `ap_idle` and `ap_ready` left out of the check; a transaction
  that never ends reported and counted; the first mismatch's cycle the done's. The wizard's Clock and Reset page's
  *Handshake* row and its timeout (`web/js/tbwizard-handshake.js`), the MCP's `test_bench_wizard` `handshake` (guessed
  by default, `false`, or given). A reference model in C may have template types (`ap_uint<4>`), so Silinx HLS's C
  function is its own model.
