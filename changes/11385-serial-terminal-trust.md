In short:

- **Real boards of a project not trusted yet:** the MCP server's `serial_terminal` and the browser edition's logic analyzer capture
  wait for your trust in the project, as programming a board does.

In detail:

- **`serial_terminal` and the browser edition's capture ask for a trusted project (#11385):** on a device of the bench,
  `serial_terminal` is refused until the user trusts the project, with the message programming a board gives; so is the logic
  analyzer's capture in the browser edition, as the local server's. A port given alone, without a project, is opened as before.
