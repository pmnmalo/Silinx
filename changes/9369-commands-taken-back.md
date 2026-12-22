In short:

- **Convert to Schematic and Implement in…** that fail halfway (a full disk, a file that cannot be written) leave the
  project as it was.

In detail:

- **Convert to Schematic and Implement in… are done whole or not at all (#9369):** when one of its writes failed, Convert to
  Schematic of a module in a file with others left the module's code in no file, and Implement in… left the chip off the
  bench with its pins not written, not to be tried again. What was done before the error is now taken back, the error says
  so, and the command can be tried again; the MCP's `convert_module` and `implement_in` too. The bench of a single device
  is put back with its text exactly as it was.
