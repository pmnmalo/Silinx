In detail:

- The weekly Quality comparison against ISE builds the Optimizations Area and Fast every week and Speed once a month, on the month's first Saturday (about 17 hours a week instead of 37; Part of #6514): a `goals` job of `quality.yml` picks them by the Saturday the run is of, or as chosen by hand (Actions ▸ Quality ▸ Run workflow: by date, Area and Fast, all three, Speed); the goals a run did not build keep their earlier results, and docs/QUALITY.md says of when.
