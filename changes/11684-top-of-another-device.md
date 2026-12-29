In short:

- **A device whose top module's file is gone no longer shows another device's module of the same name as its own:** its row is a
  missing module's, and its Check Syntax says where the only one is.

In detail:

- **The Design pane (#11684):** with several devices, a device whose top module is in no file of its folder nor in the Library had
  the row of another device's module of that name, and Open, Rename and Remove there acted on the other device's file. Its Check
  Syntax passed on it: it now ends with Check Bench's error, the MCP's `check_syntax` with `node` too.
