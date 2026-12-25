In detail:

- **A module that always drives its `inout`, on a bit of a bus beside a tri-state driver, is refused (#10863):** "Multi-source" at both lines. The `Z` of the other driver, copied into the module, was taken
  for its own.
