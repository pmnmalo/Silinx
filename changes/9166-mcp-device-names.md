In detail:

- **The MCP's devices named as the bench names them (#9166):** `try_it`'s `device` takes a device's part id on the bench
  (`F1`) as its label (`icebreaker`), its description saying both; `run_process` `firmware` with no `node` builds a single
  device project's processor board, as `get_report` `memory` takes it, no longer refused.
