In detail:

- **The logic analyzer's capture and Open in VS Code wait for Trust Project (#6921):** a project from outside (imported,
  cloned, made by an assistant) is captured on the board, and opened in the editor (its program or its link), only once
  the user trusts it, as programming the board already was; the server's refusal (403) names the action, the MCP's
  `capture` and `open_in_editor` give it too.
