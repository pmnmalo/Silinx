In detail:

- **Check Constraints (#9469):** a PCF's `set_io` on a whole bus or a pattern (`led`, `led[*]`) says again that the top has no such port, as
  nextpnr-ice40 takes only each bit's name.
