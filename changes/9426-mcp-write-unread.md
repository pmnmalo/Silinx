In short:

- **An assistant no longer writes over what you saved while it was thinking:** its `write_file` is refused when the file
  changed since it last read it, and it is told to read it again.

In detail:

- **The MCP's `write_file` over a file changed since the assistant read it (#9426):** it replaced the file whatever was in
  it, and answered "Wrote" as if nothing had happened. It now writes only over the text this MCP session last read or
  wrote (`server/mcp-known.js`); a file there already that it never read is refused too. A new file and the same text
  pass, and what the assistant's own other tools write makes no refusal. `import_source` with `replace` and a PNML net's
  import have the same rule.
- **`read_file` gives a long file in parts (#9426):** its answer says where the next part starts (`start`), where it only said
  how many characters were left out. `write_file` takes a long file once the assistant has read it to its end.
