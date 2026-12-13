In short:

- In Portuguese, an HDL port is a porto everywhere (I/O Pin Planning's Portos panel, the exercises' Portos do Topo, the
  console's lines), never a porta, which is a logic gate.

In detail:

- **Porto for an HDL port (#8291):** the dictionaries called a module's port a porto in about 90 places and a porta in
  some 35. Every porta that meant an HDL port is now a porto, with its agreement (os portos, nenhum porto está ligado,
  Arraste-o, Retirá-lo, acrescentados / removidos): I/O Pin Planning's Board view and its Ports panel, the graded
  exercises, the console's lines (Annotate Pin Locations, the pins of a module's changed ports, a symbol's ports
  changed), the bench's errors, the circuit's parts that are no HDL port, the HLS summary's top function. A porta that
  is a logic gate (portas NAND, portas lógicas, Menos portas) is kept, and so is the serial port, a porta série, the rule's one exception. The
  rule is in docs/UI-GUIDELINES.md. Tests: web-i18n; the UI tests pins-check, exercise, pinplanner-text,
  pinplanner-board, drawing-check.
