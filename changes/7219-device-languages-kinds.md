In detail:

- **The devices' default languages ask their kinds' descriptions (#7219):** `core/device-languages.js` finds a part's
  kind of device from a table of the node kind (and the board's language) each kind is, and its part's fields keyed by
  its id, instead of testing node kinds by name; `test/kind-conditions.test.js` (#6051) passes again on main.
