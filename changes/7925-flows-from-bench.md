In detail:

- **The flows read the bench (#7925):** Simulate's tree and the MCP's `run_process` follow what the bench holds, never
  the project's profile; with no device chosen on a bench of several devices, Build builds every device: `run_process`
  synthesize, implement or bitstream with no `node` runs on every FPGA, where it was refused.
