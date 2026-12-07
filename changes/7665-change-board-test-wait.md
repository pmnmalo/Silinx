In detail:

- **The UI test device-change-board waits for the bench's part (#7665):** after Change… on a single device, it read the
  bench part renamed with its board before the command had written it, which a slow run could do (CI). It now waits for
  the part and silinx.json's board.
