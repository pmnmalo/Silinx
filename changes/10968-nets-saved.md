In detail:

- **The nightly's Petri nets saved as soon as they are downloaded (#10968)**: they were kept only when the whole job passed, so a
  failure in its other steps made the next night download them again.
