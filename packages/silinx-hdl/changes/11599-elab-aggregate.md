In detail:

- **The aggregates' elaboration in a module of its own (#11599, #405):** `elab-aggregate.js` holds what was `elab-expr.js`'s aggregates (`bindAggregate`, `unconstrainedAggregate`, `bitRuns`), moved as they were; `elab-expr.js`, at 997 lines, goes to 814. No change in behaviour.
