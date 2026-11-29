In detail:

- **test/kind-conditions passes again (#6437):** `core/bench-system.js` (#6433) asks each node kind's description (its
  settings, its board, an instrument's part, its default interfaces and language) instead of comparing node kinds by
  name, as #6051's ratchet wants. No change in behaviour.
