In short:

- **Program All says what each programmer said:** each board is programmed in turn, its programmer's lines in the console
  (arduino-cli's too, hidden before), then a summary, a line a board: programmed, failed and why, or not programmed and why.

In detail:

- **The bench's four steps, Program All (#6651):** each node's programmer's own lines in the log (arduino-cli's upload's,
  avrdude's verify or its error, shown as it says them), then a summary a node (core/system-program.js summaryLines: its
  image, its programmer, its board, its outcome), in the local server's Program All and the browser edition's (Web
  Serial). The job's result has each node's outcome (`nodes`: status, image, programmer, board, what its programmer
  said, error), kept when the job fails; the MCP's `program_board` with `node` returns them (`data.nodes`).
