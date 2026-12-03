In short:

- **Templates in the Circuit editor:** the toolbar's Templates… inserts a typical setup into a circuit or the bench: a
  breadboard with its power connected, switches and LEDs, or a display, a counter, an adder and the other assemblies of
  ICs, already wired.

In detail:

- **The Circuit editor's Templates… (#7056):** its toolbar's button opens Insert Template, the Digital Electronic Circuit
  Wizard's setups and their parameters (breadboards and a supply, switches and LEDs, a 7-segment display, a counter with
  its display, an adder, a gate test bench, a comparator, a decoder or multiplexer, a shift register, flip-flops). The
  setup chosen is placed below what the circuit holds, each part a new id, undone as one edit; a part the circuit cannot
  hold is refused as a paste is (#6809); hidden in a read-only circuit (`web/js/circuit-templates-ui.js`,
  `core/circuit-templates.js` insertTemplate, a parameter not given its default). The MCP's `edit_circuit` has the
  operation `template { template, params }`. English and Portuguese (Modelos…, Inserir Modelo).
