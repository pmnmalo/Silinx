In detail:

- **Microcontroller architectures and System node kinds tested by name, a ratchet (#6051, the audit #5902's
  guards):** test/kind-conditions.test.js finds `arch === 'avr'` and `kind === 'mcu'`-style conditions in web/js, core/
  and server/; today's (40 on an architecture in 20 files, 219 on a node kind in 69) are listed, a new one fails, the
  lists only shrinking as the node kinds' registry takes them.
