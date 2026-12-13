In short:

- **Removing a used Library module:** Silinx asks whether to remove it (its instances then missing) or to make a local
  copy of it in each place that uses it.

In detail:

- **Remove of a used Library module asks Make Local Copies or Remove (#8231):** its uses named, Make Local Copies gives
  each device using it (and the bench, for its chips) a copy of its own first, Remove takes its uses away with it as
  before, then the question of its files; the MCP's `remove_from_project` and `delete_file` `in_use` (`copy` or
  `remove`), refused without when it has uses.
