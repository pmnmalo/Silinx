In short:

- An untrusted System project's Arduino node is no longer programmed over Web Serial: Program Node and Program All say
  why, with the Trust Project button, as programming an FPGA does.

In detail:

- **A System's Program Node and Program All refuse an untrusted project before any board or port is asked for (#6236):**
  the browser edition's Web Serial upload and the local server's lone Arduino's (`web/js/system-program-ui.js`), the
  refusal `untrustedMessage`'s, so the console and the Errors tab carry its Trust Project button; the local server's
  program plan (`server/system-program.js` `programPlan`, GET /projects/:p/program-plan) refuses it too, and
  `startSystemProgram` (the MCP's program_board with node) through it.
