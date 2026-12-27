In detail:

- **The MCP's `new_part` refused for a part already there names the tool that changes it (#11364):** its message said
  `replace: true replaces it`, which `new_part` does not take; it is now `(edit_part changes it)`, for a project's part and for
  your library's. `import_part`, which takes `replace`, keeps its message.
