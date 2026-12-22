In detail:

- **The iCE40's boards in a module of their own (#9580):** `core/boards-ice40.js`, out of `core/boards.js`, which was at the
  limit of 1000 lines and still exports what moved. No change of behaviour.
