In detail:

- **No node kind named in check_syntax's choice of a processor board's program (#8652):** `core/device-check.js` (#8605)
  compared a node's kind with `'mcu'`, a condition `test/kind-conditions.test.js` forbids. It now uses the build plan's
  kinds (`PLAN_KINDS`) and the kinds whose sources are C (`nodeLangs`). The behaviour is unchanged.
